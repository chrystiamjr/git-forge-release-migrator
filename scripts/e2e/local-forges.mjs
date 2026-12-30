import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const commits = { 'v1.0.0': '1'.repeat(40), 'v2.0.0': '2'.repeat(40) };
const [first, second] = Object.keys(commits);
const asset = Buffer.from([0, 255, 71, 70, 82, 77, 10]);
const github = '/api.github.com/repos/acme/source';
const gitlab = '/gitlab.com/api/v4/projects/acme%2Ftarget';
const attachment = 'attachment.bin';
const uploadUrl = '/acme/target/uploads/fixture/' + attachment;
const releases = Object.keys(commits).map(tag => ({
  tag_name: tag, name: 'Release ' + tag, target_commitish: commits[tag],
  body: 'Migration pilot notes for ' + tag + '\n',
  assets: tag === second ? [{name: attachment, url: 'https://api.github.com/repos/acme/source/releases/assets/7'}] : [],
}));

export async function localForges(directory, { keepFailure = false, expectPersistent = false } = {}) {
  const tags = {}, published = {}, writes = [], errors = [];
  let uploaded, stage = 'starting', openedAt;
  const state = () => ({ stage, tags, releases: published, upload_hex: uploaded?.toString('hex'), writes, errors });
  const persist = () => writeFile(join(directory, 'destination.json'), JSON.stringify(state(), null, 2));

  async function evidence(phase, body) {
    assert.equal(stage, phase === 'partial' ? 'initial' : 'retry');
    const partial = phase === 'partial';
    const dir = join(directory, phase);
    await mkdir(dir);
    const image = Buffer.from(body.png, 'base64');
    assert.deepEqual(image.subarray(0, 8), Buffer.from('89504e470d0a1a0a', 'hex'));
    await Promise.all([
      writeFile(join(dir, 'window.png'), image),
      writeFile(join(dir, 'migration-log.jsonl'), body.log),
      writeFile(join(dir, 'summary.json'), body.summary),
      writeFile(join(dir, 'failed-tags.txt'), body.failed),
      writeFile(join(dir, 'destination.json'), JSON.stringify(state(), null, 2)),
    ]);
    const summary = JSON.parse(body.summary);
    const log = body.log.trim().split('\n').map(line => JSON.parse(line));
    assert.equal(summary.schema_version, 2);
    assert.equal(summary.command, partial ? 'migrate' : 'resume');
    const failed = partial || expectPersistent;
    assert.equal(body.outcome, failed ? 'partial_failure' : 'success');
    assert.deepEqual(summary.failed_tags, failed ? [second] : []);
    assert.equal(body.failed, failed ? second + '\n' : '');
    assert.equal(summary.counts.tags_failed, failed ? 1 : 0);
    assert.equal(summary.counts.tags_created, partial || !failed ? 1 : 0);
    assert.equal(summary.counts.releases_created, partial || !failed ? 1 : 0);
    if (partial || !failed) {
      const tag = partial ? first : second;
      assert(log.some(row => row.status === 'tag_created' && row.tag === tag));
      assert(log.some(row => row.status === 'created' && row.tag === tag));
    }
    if (partial) {
      assert.match(summary.retry_command, /^gfrm resume /);
      assert(log.some(row => row.status === 'tag_failed' && row.tag === second));
      assert.deepEqual(tags, { [first]: commits[first] });
      assert.deepEqual(Object.keys(published), [first]);
      assert(writes.some(row => row.tag === second && row.status === 503));
      stage = 'retry';
    } else if (expectPersistent) {
      assert.match(summary.retry_command, /^gfrm resume /);
      assert(log.every(row => row.tag === second));
      assert(log.some(row => row.status === 'tag_failed'));
      assert.deepEqual(tags, {[first]: commits[first]});
      assert.deepEqual(Object.keys(published), [first]);
      assert.equal(published[first].description, releases[0].body);
      assert.equal(uploaded, undefined);
      assert.deepEqual(writes.filter(row => row.stage === 'retry'), [
        {stage: 'retry', operation: 'tag', tag: second, ref: commits[second], status: 503},
      ]);
      assert.deepEqual(errors, []);
      stage = 'verified';
    } else {
      assert.equal(summary.retry_command, '');
      assert(log.every(row => row.tag === second));
      assert.deepEqual(tags, commits);
      assert.deepEqual(uploaded, asset);
      assert.deepEqual(Object.keys(published).sort(), [first, second]);
      assert.deepEqual(writes.filter(row => row.stage === 'retry').map(row => row.operation), ['tag', 'upload', 'release']);
      assert.equal(writes.filter(row => row.tag === first && row.operation === 'tag').length, 1);
      for (const release of releases) {
        const target = published[release.tag_name];
        assert.equal(target.name, release.name);
        assert.equal(target.description, release.body);
        assert.deepEqual(target.assets.links, release.tag_name === first ? [] :
          [{ name: attachment, url: 'https://gitlab.com' + uploadUrl, link_type: 'other' }]);
      }
      assert.deepEqual(errors, []);
      stage = 'verified';
    }
  }

  async function route(request, response) {
    const url = new URL(request.url, 'http://127.0.0.1');
    const path = url.pathname;
    const method = request.method;
    function send(status, data) {
      response.writeHead(status, {'Content-Type': Buffer.isBuffer(data) ? 'application/octet-stream' : 'application/json'});
      response.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
    }
    const body = new Request(url, {method, headers: request.headers,
      ...(method === 'POST' ? {body: request, duplex: 'half'} : {})});
    if (method === 'POST' && path.startsWith('/pilot/')) {
      const phase = path.slice('/pilot/'.length);
      if (phase === 'opened') {
        assert.equal(stage, 'starting');
        stage = 'initial';
        openedAt = Date.now();
      } else {
        assert(['partial', 'resumed'].includes(phase));
        await evidence(phase, await body.json());
      }
      await persist();
      return send(200, {});
    }
    if (path.startsWith(github + '/')) {
      assert.equal(method, 'GET');
      assert.equal(request.headers.authorization, 'Bearer pilot-source');
      for (const release of releases) {
        if (path === github + '/releases/tags/' + release.tag_name) return send(200, release);
        if (path === github + '/commits/' + release.tag_name) return send(200, {sha: commits[release.tag_name]});
      }
      if (path === github + '/releases') {
        assert.equal(url.search, '?per_page=100&page=1');
        return send(200, releases);
      }
      if (path === github + '/releases/assets/7') return send(200, asset);
    }
    if (path.startsWith(gitlab + '/')) {
      assert.equal(request.headers['private-token'], 'pilot-target');
      const resource = path.slice(gitlab.length);
      if (method === 'GET') {
        if (resource === '/releases' || resource === '/repository/tags') {
          assert.equal(url.search, '?per_page=100&page=1');
          return send(200, resource === '/releases' ? Object.values(published) : Object.keys(tags).map(name => ({name})));
        }
        for (const [tag, sha] of Object.entries(commits)) {
          if (resource === '/repository/commits/' + sha) return send(200, {id: sha});
          if (resource === '/repository/tags/' + tag) return send(tags[tag] ? 200 : 404, {name: tag, commit: {id: tags[tag]}});
          if (resource === '/releases/' + tag) return send(published[tag] ? 200 : 404, published[tag] ?? {});
        }
      }
      if (method === 'POST' && resource === '/repository/tags') {
        const form = await body.formData();
        const tag = form.get('tag_name');
        assert(Object.hasOwn(commits, tag));
        assert.equal(form.get('ref'), commits[tag]);
        const status = tag === second && (stage === 'initial' || keepFailure) ? 503 : tags[tag] ? 409 : 201;
        writes.push({stage, operation: 'tag', tag, ref: commits[tag], status});
        if (status === 201) tags[tag] = commits[tag];
        return send(status, {name: tag});
      }
      if (method === 'POST' && resource === '/uploads') {
        const file = (await body.formData()).get('file');
        assert.equal(file.name, attachment);
        uploaded = Buffer.from(await file.arrayBuffer());
        writes.push({stage, operation: 'upload', name: file.name, status: 201});
        return send(201, {url: uploadUrl});
      }
      if (method === 'POST' && resource === '/releases') {
        const data = await body.json();
        assert(Object.hasOwn(tags, data.tag_name));
        assert(!Object.hasOwn(published, data.tag_name));
        published[data.tag_name] = data;
        writes.push({stage, operation: 'release', tag: data.tag_name, status: 201});
        return send(201, data);
      }
    }
    throw new Error('Unexpected operation ' + method + ' ' + url.pathname);
  }
  const server = createServer((req, res) => route(req, res).catch(error => {
    const detail = req.method + ' ' + req.url + ': ' + error.message;
    errors.push(detail);
    console.error(detail);
    res.writeHead(400);
    res.end(detail);
  }));
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  return {port: server.address().port, get openedAt() { return openedAt; }, state,
    async close() {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
      await persist();
    }};
}
