window.TK = window.TK || {};

(function (TK) {
  let peer = null;
  let conn = null;
  let role = 'solo'; // 'solo' | 'host' | 'joining' | 'guest'
  let remoteInput = null;
  let lastSent = 0;

  const hooks = {
    onStatus: () => {},
    onLinkReady: () => {},
    onHostStartMatch: () => {},
    onGuestState: () => {},
    onDisconnect: () => {}
  };

  function cleanup(newRole, msg) {
    conn = null;
    remoteInput = null;
    role = newRole;
    hooks.onStatus(msg);
    hooks.onDisconnect(newRole);
  }

  function hostRoom() {
    if (!window.Peer) return hooks.onStatus('Online library (PeerJS) failed to load.');
    if (peer) return hooks.onStatus('Room already active — share the link above.');
    const code = Math.random().toString(36).slice(2, 8);
    hooks.onStatus('Creating online room…');
    peer = new Peer('rocketfeet-' + code);
    peer.on('open', () => {
      role = 'host';
      remoteInput = null;
      const u = new URL(location.href);
      u.search = '?room=' + code;
      hooks.onLinkReady(u.href);
      hooks.onStatus('Share this link with a friend!');
    });
    peer.on('connection', c => {
      if (conn) { c.on('open', () => c.close()); return; }
      conn = c;
      c.on('open', () => {
        hooks.onHostStartMatch();
        hooks.onStatus('Friend joined! You are BLUE.');
      });
      c.on('data', d => { remoteInput = d; });
      c.on('close', () => cleanup('host', 'Friend left. Bot takes over.'));
    });
    peer.on('error', e => hooks.onStatus('Connection issue: ' + e.type));
  }

  function joinRoom(code) {
    if (!window.Peer) return hooks.onStatus('Online library (PeerJS) failed to load.');
    role = 'joining';
    hooks.onStatus('Joining room…');
    peer = new Peer();
    peer.on('open', () => {
      conn = peer.connect('rocketfeet-' + code);
      conn.on('open', () => {
        role = 'guest';
        hooks.onStatus('Connected! You are ORANGE.');
      });
      conn.on('data', d => hooks.onGuestState(d));
      conn.on('close', () => cleanup('solo', 'Host left. Playing vs bot.'));
    });
    peer.on('error', e => {
      role = 'solo';
      hooks.onStatus('Could not join (' + e.type + ').');
    });
  }

  function sendGuestInput(inp, loadout) {
    if (role !== 'guest' || !conn || !conn.open) return;
    conn.send(Object.assign({ loadout }, inp));
  }

  function sendHostState(S, now) {
    if (role !== 'host' || !conn || !conn.open) return;
    if (now - lastSent < 30) return;
    lastSent = now;
    // Strip heavy replay buffer frames before sending over WebRTC
    const slim = Object.assign({}, S, { replay: null });
    conn.send(slim);
  }

  TK.Net = {
    hooks,
    hostRoom,
    joinRoom,
    sendGuestInput,
    sendHostState,
    getRole: () => role,
    hasPeerConn: () => !!(conn && conn.open),
    getRemoteInput: () => remoteInput
  };
})(window.TK);
