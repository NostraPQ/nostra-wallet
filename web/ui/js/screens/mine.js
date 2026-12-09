// The built-in miner: start and stop, threads, method, speed, blocks found and rewards.
import { addressProblem, coins } from '../../../core/money.js';
import { line } from '../charts.js';
import { $, $$, copyBtn, esc, icon, nf, secs, speed, toast, when } from '../dom.js';
import { emptyState, here, host, loadAccount, me, node, page, state, NM, amount, testTag } from '../state.js';
import { timeToBlock } from '../../../core/minerule.js';
import { arm, disarm, ruleState } from '../minerule.js';

const WHEN = [['always', 'Whenever it’s on'], ['idle', 'When I’m away'], ['charging', 'When charging'], ['either', 'When away or charging']];

export function mine() {
  let s = null, net = null, timer = 0;
  const m = host.miner;

  const numbers = () => {
    if (!s || !$('#mstats')) return;
    const a = state.account, d = Number(net?.status?.difficulty ?? 0), power = net?.stats?.power ?? 0;
    const share = s.speed && power ? Math.min(100, (s.speed / Math.max(power, s.speed)) * 100) : 0;
    const rewards = (a?.mined?.blocks ?? []).reduce((sum, b) => sum + BigInt(b.reward), 0n);
    const tile = (k, v, sm, ic) => `<div class="tile"><dt>${icon(ic)}${k}</dt><dd>${v}</dd><small>${sm}</small></div>`;
    $('#mstats').innerHTML = tile('Blocks found', nf(s.found.length), `this session${s.stale ? `, ${nf(s.stale)} too late` : ''}`, 'block')
      + tile('All blocks mined', nf(a?.mined?.count ?? 0), 'by this address', 'pick')
      + tile('Rewards', amount(rewards, 2), `${testTag()} Newest 50 blocks`, 'chart')
      + tile('Your share', share ? `${nf(share, 1)}%` : '—', 'of the network’s speed', 'peers')
      + tile('Next block, about', timeToBlock(d, s.speed) ? secs(timeToBlock(d, s.speed)) : '—', s.speed ? 'on average at this speed; it’s luck' : 'start mining to estimate', 'clock')
      + tile('Difficulty', d ? nf(d) : '—', 'tries a block', 'bolt');
  };

  // A found block's real reward, as the node lists it for this address (rewards change with halvings and the tail).
  // Until the node lists the block, a dash.
  const reward = f => { const b = (state.account?.mined?.blocks ?? []).find(x => Number(x.height) === Number(f.height)); return b?.reward != null ? `+${amount(b.reward, 4)}` : '<span class="sub" title="Shows once the node lists the block">—</span>'; };
  const tell = () => {
    if (!s || !$('#speed')) return;
    $('#speed').innerHTML = `${speed(s.speed)}<small> hashes a second</small>`;
    const held = !s.on && ruleState().paused;
    $('#go').textContent = s.on || held ? 'Stop mining' : 'Start mining';
    $('#go').classList.toggle('main', !s.on && !held);
    $('#mtag').className = `tag ${s.on ? 'ok' : ''}`; $('#mtag').innerHTML = `<i class="d"></i>${s.on ? `Running · ${nf(s.threads)} thread${s.threads > 1 ? 's' : ''}` : 'Stopped'}`;
    $('#mineto').disabled = s.on;
    $$('input[name=method]').forEach(i => { i.disabled = s.on || i.dataset.ready !== 'true'; });
    const r = ruleState();
    $('#msay').innerHTML = s.error ? esc(s.error) : !s.on && r.paused ? `Paused by your rule (${esc(WHEN.find(w => w[0] === (state.settings?.mineWhen ?? 'always'))[1].toLowerCase())}). It starts again by itself.` : s.on ? (s.found[0] ? `Found block ${nf(s.found[0].height)}, ${when(s.found[0].time)}. Rewards can be spent after 20 more blocks.` : 'Mining. Finding a block is luck, so it can take a while.') : 'Not mining.';
    $('#msay').className = s.error ? 'say bad' : 'say';
    const now = Date.now() / 1000;
    line($('#mc'), s.history.map((v, i) => ({ t: now - s.history.length + 1 + i, v })), { h: 160, unit: 'hashes a second', least: 10, format: v => speed(v) });
    $('#found').innerHTML = s.found.length ? `<table class="k-table static"><thead><tr><th>Block</th><th>Id</th><th class="r">Reward</th><th class="r">Found</th></tr></thead><tbody>${s.found.slice(0, 12).map(f => `<tr><td><span class="tcell"><span class="dir in">${icon('block')}</span><b>${nf(f.height)}</b></span></td><td class="mono cut">0x${esc(String(f.id).slice(0, 24))}… ${copyBtn(`0x${f.id}`, 'Copy block id')}</td><td class="r num amt-in">${reward(f)}</td><td class="r sub">${when(f.time)}</td></tr>`).join('')}</tbody></table>` : emptyState({ title: 'No blocks found here yet', text: 'Finding a block is luck. Start mining and they’ll show up here.' });
    numbers();
  };

  const threadsLabel = () => { $('#tv').textContent = `${$('#t').value} of ${s?.cores ?? 1}`; };
  const onTheme = () => tell();

  return {
    html: `${page({ title: 'Miner', art: 'officina', alt: 'An engraved mining hall: a temple of turning fans, two arcaded wings and a treasury tower at each end', la: 'Fodina', sub: host.miner?.native ? 'Native threads on this computer. The miner needs just your address, never your keys.' : 'This browser mines with web workers. The desktop app mines much faster.', acts: '<span class="tag" id="mtag"><i class="d"></i>Stopped</span><button class="btn main" id="go" type="button">Start mining</button>' })}
      <div class="deck">
        <div class="k-panel sheet s7"><div class="sheet-h"><h3>${icon('bolt')} Hash speed</h3><span class="sub">last 60 seconds</span></div><div class="sheet-b">
          <div id="speed" class="speed">0</div><div class="chart" id="mc" style="margin-top:12px"></div>
          <p class="say" id="msay" role="status"></p></div></div>
        <div class="k-panel sheet s5"><div class="sheet-h"><h3>${icon('gear')} Settings</h3></div><div class="sheet-b">
          <label>Rewards go to<input id="mineto" class="mono" value="${esc(me())}" autocomplete="off" spellcheck="false"></label>
          <label style="margin-top:16px">Threads: <b id="tv" style="color:var(--text)"></b><input type="range" id="t" min="1" max="1" value="1"></label>
          <p class="hint">More threads mine faster but make the computer warmer and slower for other work.</p>
          <label style="margin-top:16px">Mine<select id="when">${WHEN.map(([k, t]) => `<option value="${k}"${(state.settings?.mineWhen ?? 'always') === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
          <p class="hint" id="whenhint">“Away” means no clicks or keys for 2 minutes, or the window hidden. It works while the wallet window is open.</p>
          <div style="margin-top:16px"><span class="flabel">Method</span><div class="methods" id="methods"></div></div>
        </div></div>
        <div class="s12"><div class="tiles flat" id="mstats"></div></div>
        <div class="k-panel sheet s12"><div class="sheet-h"><h3>${icon('block')} Blocks found here</h3></div><div class="sheet-b tight" id="found"></div></div>
      </div>`,
    async run(onEnd) {
      s = await m.state();
      $('#t').max = s.cores; $('#t').value = s.on ? s.threads : Math.min(s.cores, state.settings?.threads || s.threads || Math.max(1, Math.floor(s.cores / 2))); threadsLabel();
      $('#methods').innerHTML = s.algorithms.map(a => `<label class="method" aria-disabled="${!a.ready}"><input type="radio" name="method" value="${esc(a.id)}" data-ready="${a.ready === true}" ${a.id === s.algorithm ? 'checked' : ''} ${a.ready ? '' : 'disabled'}><span><b>${esc(a.title)}</b> <span class="tag ${a.ready ? 'ok' : 'wait'}" style="margin-left:4px">${a.ready ? esc(here().label) : 'Later'}</span><br><span class="sub" style="font-size:12px">${a.ready ? `The mining method on the ${esc(here().label.toLowerCase())}.` : esc(a.note)}</span></span></label>`).join('');
      $('#t').oninput = threadsLabel;
      $('#when').onchange = async e => {
        state.settings = await host.saveSettings({ ...state.settings, mineWhen: e.target.value });
        const c = ruleState().charging;
        $('#whenhint').textContent = e.target.value === 'always' ? 'The miner runs whenever you switch it on.' : `${c === null && e.target.value !== 'idle' ? 'This system doesn’t say whether it’s charging, so it counts as charging. ' : ''}“Away” means no clicks or keys for 2 minutes, or the window hidden. It works while the wallet window is open.`;
        toast('Saved.', 'good');
      };
      $('#t').onchange = async () => {
        state.settings = await host.saveSettings({ ...state.settings, threads: Number($('#t').value) });
        if (s.on) { const opts = { address: s.address, threads: Number($('#t').value), algorithm: s.algorithm }; arm(opts); s = await m.start(opts); tell(); }
      };
      $('#go').onclick = async () => {
        try {
          if (s.on || ruleState().paused) { disarm(); s = await m.stop(); }
          else {
            const to = $('#mineto').value.trim(), problem = addressProblem(to);
            if (problem) { $('#msay').textContent = problem; $('#msay').className = 'say bad'; return; }
            const opts = { address: to, threads: Number($('#t').value), algorithm: $('input[name=method]:checked')?.value ?? 'scrypt' };
            arm(opts); s = await m.start(opts);
          }
        } catch (e) { $('#msay').textContent = e.message; $('#msay').className = 'say bad'; toast(e.message, 'bad'); return; }
        toast(s.on ? 'Mining started.' : 'Mining stopped.', 'good');
        tell(); dispatchEvent(new Event('mining'));
      };
      const look = async () => { try { net = { status: state.status, stats: await node.stats() }; await loadAccount(); } catch { /* shown elsewhere */ } numbers(); };
      look(); tell();
      timer = setInterval(async () => { try { s = await m.state(); tell(); } catch { /* app closed */ } }, 1000);
      const slow = setInterval(look, 10_000);
      onEnd(() => { clearInterval(timer); clearInterval(slow); });
    },
    onTheme,
  };
}
