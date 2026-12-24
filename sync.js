(function () {
  const STORAGE_KEY = 'yi-qi-yong-sync-config-v1';
  const DEFAULT_CONFIG = {
    url: 'https://qtvbiuipbogdokxfmxrc.supabase.co',
    anonKey: 'sb_publishable_rsprrOUiU4c9H6kKdAVJ1Q_HnnMJK-B'
  };
  let client = null;
  let session = null;
  let channel = null;
  let config = null;
  let remoteUpdatedAt = '';
  let onRemoteState = () => {};
  let onStatus = () => {};

  function readConfig() {
    try { return { ...DEFAULT_CONFIG, ...(JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') || {}) }; } catch (_) { return DEFAULT_CONFIG; }
  }
  function status(text, connected = false) { onStatus(text, connected); }
  function createClient(url, anonKey) {
    if (!window.supabase?.createClient) throw new Error('同步组件未载入，请连接网络后重试。');
    return window.supabase.createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  }
  async function pullOnce() {
    if (!client || !session) return;
    const { data, error } = await client.from('shared_fund_state').select('state,updated_at').eq('id', 'main').eq('owner_id', session.user.id).maybeSingle();
    if (error) throw error;
    if (data && data.updated_at > remoteUpdatedAt) {
      remoteUpdatedAt = data.updated_at;
      onRemoteState(data.state);
    }
  }
  async function push(state) {
    if (!client || !session) return;
    const updatedAt = new Date().toISOString();
    const { error } = await client.from('shared_fund_state').upsert({ id: 'main', owner_id: session.user.id, state, updated_at: updatedAt }, { onConflict: 'id' });
    if (error) { status('同步失败 · 点此重连', false); return; }
    remoteUpdatedAt = updatedAt;
    status('已同步', true);
  }
  function listen() {
    if (!client || !session) return;
    if (channel) client.removeChannel(channel);
    channel = client.channel('shared-fund-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shared_fund_state', filter: `owner_id=eq.${session.user.id}` }, payload => {
        const row = payload.new;
        if (row?.state && row.updated_at > remoteUpdatedAt) {
          remoteUpdatedAt = row.updated_at;
          onRemoteState(row.state);
          status('刚刚同步', true);
        }
      })
      .subscribe(state => {
        if (state === 'SUBSCRIBED') status('实时同步中', true);
        else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') status('正在重新连接…', false);
      });
  }
  async function start(localState) {
    const { data, error } = await client.from('shared_fund_state').select('state,updated_at').eq('id', 'main').eq('owner_id', session.user.id).maybeSingle();
    if (error) throw error;
    if (data) {
      remoteUpdatedAt = data.updated_at;
      onRemoteState(data.state);
    } else {
      await push(localState);
    }
    listen();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pullOnce().catch(() => status('同步暂时离线', false)); });
    window.addEventListener('online', () => pullOnce().catch(() => status('正在重新连接…', false)));
  }
  async function connect(values, localState) {
    config = { url: values.url.trim().replace(/\/$/, ''), anonKey: values.anonKey.trim(), email: values.email.trim() };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    client = createClient(config.url, config.anonKey);
    status('正在连接…', false);
    const { data, error } = await client.auth.signInWithPassword({ email: config.email, password: values.password });
    if (error) throw error;
    session = data.session;
    await start(localState);
    return true;
  }
  async function restore(localState) {
    config = readConfig();
    if (!config?.url || !config?.anonKey) { status('尚未连接', false); return; }
    client = createClient(config.url, config.anonKey);
    const { data } = await client.auth.getSession();
    session = data.session;
    if (!session) { status('连接同步', false); return; }
    try { await start(localState); status('实时同步中', true); }
    catch (_) { status('同步暂时离线', false); }
  }
  async function disconnect() {
    if (channel && client) await client.removeChannel(channel);
    channel = null;
    if (client) await client.auth.signOut();
    client = null; session = null; remoteUpdatedAt = '';
    localStorage.removeItem(STORAGE_KEY);
    status('尚未连接', false);
  }
  async function prepareRecovery() {
    const params = new URLSearchParams(location.hash.replace(/^#/, ''));
    if (params.get('error') || params.get('error_code')) return { invalid: true };
    if (params.get('type') !== 'recovery' || !params.get('access_token') || !params.get('refresh_token')) return { recovery: false };
    config = readConfig();
    client = createClient(config.url, config.anonKey);
    const { data, error } = await client.auth.setSession({ access_token: params.get('access_token'), refresh_token: params.get('refresh_token') });
    if (error) return { invalid: true };
    session = data.session;
    return { recovery: true };
  }
  async function updatePassword(password) {
    if (!client || !session) throw new Error('重设会话已失效，请重新发送邮件。');
    const { error } = await client.auth.updateUser({ password });
    if (error) throw error;
    history.replaceState(null, '', `${location.pathname}${location.search}`);
  }
  window.FundSync = { connect, restore, push, disconnect, status, prepareRecovery, updatePassword, defaults: DEFAULT_CONFIG, setCallbacks(callbacks) { onRemoteState = callbacks.onRemoteState || onRemoteState; onStatus = callbacks.onStatus || onStatus; } };
})();
