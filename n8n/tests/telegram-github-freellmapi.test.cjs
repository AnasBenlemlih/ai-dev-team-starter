const assert = require('node:assert/strict');
const test = require('node:test');
const workflow = require('../workflows/telegram-github-freellmapi.json');

const byName = new Map(workflow.nodes.map(node => [node.name, node]));
const config = 'Configurer et filtrer';
const ai = 'Formater avec FreeLLMAPI';
const validate = 'Verifier le brouillon';
const github = 'Creer une issue GitHub';
const report = 'Verifier la creation';
const reply = 'Repondre sur Telegram';
const repo = 'example/docs-test';
const chatId = 123456789;

const command = text => ({ message: { from: { id: chatId }, chat: { id: chatId, type: 'private' }, text } });
const configure = source => source
  .replace('ALLOWED_TELEGRAM_USER_IDS = []', `ALLOWED_TELEGRAM_USER_IDS = [${chatId}]`)
  .replace('ALLOWED_REPOS = []', `ALLOWED_REPOS = ['${repo}']`);

function runCode(name, payload, parsed, edit = code => code) {
  const { jsCode } = byName.get(name).parameters;
  const execute = new Function('$input', '$', edit(jsCode));
  return execute({ first: () => ({ json: payload }) }, source => {
    assert.equal(source, config);
    return { first: () => ({ json: parsed }) };
  });
}

function evaluate(expression, json) {
  assert.match(expression, /^=\{\{.*\}\}$/s);
  return new Function('$json', `return (${expression.slice(3, -2)})`)(json);
}

const parse = text => runCode(config, command(text), undefined, configure)[0].json;
const target = { chatId, repo };
const issue = { title: 'Update the guide', body: 'Add a configuration example.' };
const completion = (content, finish_reason = 'stop') => ({
  statusCode: 200,
  body: { choices: [{ finish_reason, message: { content } }] },
});

test('import has no credentials, is inactive, and wires both branch outputs', () => {
  assert.equal(workflow.active, false);
  assert.equal(byName.size, workflow.nodes.length);
  assert.equal(new Set(workflow.nodes.map(node => node.id)).size, workflow.nodes.length);
  assert.ok(workflow.nodes.every(node => !node.credentials));
  assert.ok(byName.get('Telegram Trigger').typeVersion > 1);
  const next = Object.fromEntries(Object.entries(workflow.connections)
    .map(([source, { main }]) => [source, main.map(output => output[0].node)]));
  assert.deepEqual(next, {
    'Telegram Trigger': [config],
    [config]: ['Commande autorisee ?'],
    'Commande autorisee ?': [ai, reply],
    [ai]: [validate],
    [validate]: ['Brouillon valide ?'],
    'Brouillon valide ?': [github, reply],
    [github]: [report],
    [report]: [reply],
  });
});

test('drops a command unless it comes from the configured user in a private chat', () => {
  const update = command(`/new ${repo} | Hello`);
  assert.deepEqual(runCode(config, update), []);
  const otherSender = structuredClone(update);
  otherSender.message.from.id += 1;
  otherSender.message.chat.id += 1;
  const group = structuredClone(update);
  group.message.chat.type = 'group';
  const mismatchedChat = structuredClone(update);
  mismatchedChat.message.chat.id += 1;
  for (const payload of [otherSender, group, mismatchedChat, {}]) {
    assert.deepEqual(runCode(config, payload, undefined, configure), []);
  }
});

test('rejects invalid commands, non-allowlisted repositories, and oversized text before inference', () => {
  for (const text of ['/start', `/new ${repo} |   `, '/new example/other | Hello',
    '/new example/../other | Hello', '/new example/docs-test?secret=x | Hello',
    `/new ${repo} | ${'a'.repeat(2001)}`]) {
    const result = parse(text);
    assert.equal(result.submit, false, text.slice(0, 100));
    assert.equal(result.chatId, chatId);
    assert.ok(result.replyText);
  }
  assert.equal(parse(`/new ${repo} | ${'a'.repeat(2000)}`).submit, true);
});

test('builds the OpenAI-compatible request from only the authorized description', () => {
  const parsed = parse(`/new EXAMPLE/docs-test | First line\nSecond line`);
  assert.deepEqual(parsed, {
    chatId,
    repo: 'EXAMPLE/docs-test',
    request: 'First line\nSecond line',
    modelId: 'auto',
    submit: true,
  });
  const params = byName.get(ai).parameters;
  assert.equal(params.url, 'http://host.docker.internal:3001/v1/chat/completions');
  const body = evaluate(params.jsonBody, parsed);
  assert.equal(body.model, 'auto');
  assert.equal(body.stream, false);
  assert.deepEqual(body.messages[1], { role: 'user', content: parsed.request });
  assert.ok(!JSON.stringify(body).includes(parsed.repo));
  assert.ok(!JSON.stringify(body).includes(String(chatId)));
});

test('accepts JSON and JSON fenced in Markdown without using any model-supplied repo or chat ID', () => {
  const output = JSON.stringify({ ...issue, repo: 'other/repo', chatId: 99 });
  for (const content of [output, `\`\`\`json\n${output}\n\`\`\``]) {
    const [item] = runCode(validate, completion(content), target);
    assert.deepEqual(item.json, { ...target, ...issue, ready: true });
    const params = byName.get(github).parameters;
    assert.equal(evaluate(params.url, item.json), `https://api.github.com/repos/${repo}/issues`);
    assert.deepEqual(evaluate(params.jsonBody, item.json), issue);
  }
});

test('a provider or draft error never reaches GitHub', () => {
  const invalid = [
    { statusCode: 401, body: { error: 'Do not forward provider details' } },
    { error: 'Connection timed out' },
    completion('not JSON'),
    completion(JSON.stringify({ title: '', body: 'Valid body' })),
    completion(JSON.stringify({ ...issue, title: 'one\ntwo' })),
    completion(JSON.stringify({ ...issue, title: 't'.repeat(121) })),
    completion(JSON.stringify({ ...issue, body: 'b'.repeat(6001) })),
    completion(JSON.stringify(issue), 'length'),
  ];
  for (const response of invalid) {
    const [item] = runCode(validate, response, target);
    assert.equal(item.json.ready, false);
    assert.equal(item.json.chatId, chatId);
    assert.match(item.json.replyText, /Aucune issue créée/);
    assert.doesNotMatch(item.json.replyText, /Do not forward|Connection timed out/);
  }
  const maxDraft = { title: 't'.repeat(120), body: 'b'.repeat(6000) };
  assert.equal(runCode(validate, completion(JSON.stringify(maxDraft)), target)[0].json.ready, true);
});

test('reports issue creation only after a confirmed GitHub response', () => {
  const params = byName.get(reply).parameters;
  const result = response => runCode(report, response, target)[0].json;
  const success = result({ statusCode: 201, body: { number: 42, html_url: 'https://other.invalid' } });
  assert.equal(evaluate(params.chatId, success), chatId);
  assert.equal(evaluate(params.text, success), `Issue créée : ${repo}#42\nhttps://github.com/${repo}/issues/42`);
  assert.match(result({ statusCode: 422 }).replyText, /HTTP 422/);
  for (const response of [{ statusCode: 201 }, { statusCode: 503 }, { error: 'Timeout' }]) {
    assert.match(result(response).replyText, /n’a pas confirmé/);
  }
});
