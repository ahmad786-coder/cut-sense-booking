(function () {
  const cfg = window.CUT_SENSE_CONFIG;
  const getById = typeof document !== 'undefined' && typeof document.getElementById === 'function'
    ? (id) => document.getElementById(id)
    : () => null;
  const chatLog = getById('chat-log');
  const chatForm = getById('chat-form');
  const chatInput = getById('chat-input');
  const chatSend = getById('chat-send');
  const conciergeButton = getById('concierge-button');
  const conciergeDrawer = getById('concierge-drawer');
  const conciergeBackdrop = getById('concierge-backdrop');
  const conciergeClose = getById('concierge-close');
  const heroAiLink = getById('hero-ai-link');
  const quickActions = getById('quick-actions');
  if (!chatLog || !chatForm || !chatInput) return;

  const history = [];

  function openConcierge(event) {
    if (event) event.preventDefault();
    conciergeDrawer?.classList.add('open');
    conciergeDrawer?.removeAttribute?.('inert');
    conciergeDrawer?.setAttribute('aria-hidden', 'false');
    conciergeBackdrop?.classList.remove('hidden');
    conciergeButton?.setAttribute('aria-expanded', 'true');
  }

  function closeConcierge() {
    conciergeDrawer?.classList.remove('open');
    conciergeDrawer?.setAttribute?.('inert', '');
    conciergeDrawer?.setAttribute('aria-hidden', 'true');
    conciergeBackdrop?.classList.add('hidden');
    conciergeButton?.setAttribute('aria-expanded', 'false');
  }

  conciergeButton?.addEventListener('click', openConcierge);
  conciergeClose?.addEventListener('click', closeConcierge);
  conciergeBackdrop?.addEventListener('click', closeConcierge);
  heroAiLink?.addEventListener('click', openConcierge);

  function parseBookingIntent(reply) {
    const match = /\[BOOKING_READY:([\s\S]*?)\]/i.exec(reply);
    if (!match) return null;
    const payload = match[1].trim();
    let parsed = null;
    try {
      parsed = JSON.parse(payload);
    } catch (_) {}

    if (!parsed || typeof parsed !== 'object') {
      parsed = {};
      payload.split(/[;|]/).forEach((part) => {
        const pair = /^([a-z_]+)\s*[:=]\s*(.+)$/i.exec(part.trim());
        if (!pair) return;
        const key = pair[1].toLower().replaceAll('-', '_');
        let value = pair[2].trim().replace(/^["']|["']$/g, '');
        parsed[key] = value;
      });
    }

    const intent = {};
    ['service', 'barber', 'date', 'time'].forEach((key) => {
      if (typeof parsed[key] === 'string' && parsed[key].trim()) {
        intent[key] = parsed[key].trim();
      }
    });
    return Object.keys(intent).length ? intent : null;
  }

  function appendMsg(who, text) {
    const p = document.createElement('p');
    p.style.margin = '6px 0';
    p.style.color = who === 'You' ? '#F5E6B3' : '#FFFFFF';
    p.textContent = `${who}: ${text}`;
    chatLog.appendChild(p);
    chatLog.scrollTop = chatLog.scrollHeight;
  }

  async function sendMessage(msg) {
    const text = String(msg || '').trim();
    if (!text) return;
    appendMsg('You', text);
    history.push({ role: 'user', content: text });
    chatSend.disabled = true;

    try {
      const res = await fetch(`${cfg.supabaseUrl}/functions/v1/salon-assistant`, {
        method: 'POST',
        headers: {
          'apikey': cfg.supabaseAnonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messages: history }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || !data.reply) {
        appendMsg(
          'Assistant',
          (data && typeof data.error === 'string' && data.error) ||
            'AI assistant abhi unavailable hai — baraye meharbani neeche booking form use karein.',
        );
        return;
      }
      const reply = String(data.reply);
      history.push({ role: 'assistant', content: reply });
      const intent = parseBookingIntent(reply);
      if (intent) {
        if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
          window.dispatchEvent(new CustomEvent('cutSenseBookingIntent', { detail: intent }));
        }
        closeConcierge();
      }
      const cleanReply = reply.replace(/\[BOOKING_READY:[\s\S]*?\]/g, '').trim();
      appendMsg('Assistant', cleanReply || 'Booking details received!');
    } catch {
      appendMsg('Assistant', 'AI assistant abhi unavailable hai — baraye meharbani neeche booking form use karein.');
    } finally {
      chatSend.disabled = false;
    }
  }

  chatForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = chatInput.value.trim();
    chatInput.value = '';
    await sendMessage(msg);
  });

  quickActions?.querySelectorAll('[data-message]').forEach((chip) => {
    chip.addEventListener('click', () => sendMessage(chip.dataset.message || chip.textContent));
  });
})();
