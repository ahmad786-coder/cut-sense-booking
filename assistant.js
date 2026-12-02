(function () {
  const cfg = window.CUT_SENSE_CONFIG;
  const chatLog = document.getElementById('chat-log');
  const chatForm = document.getElementById('chat-form');
  const chatInput = document.getElementById('chat-input');
  const chatSend = document.getElementById('chat-send');
  if (!chatLog || !chatForm || !chatInput) return;

  const history = [];

  function appendMsg(who, text) {
    const p = document.createElement('p');
    p.style.margin = '6px 0';
    p.style.color = who === 'You' ? '#F5E6B3' : '#FFFFFF';
    p.textContent = `${who}: ${text}`;
    chatLog.appendChild(p);
    chatLog.scrollTop = chatLog.scrollHeight;
  }

  chatForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = chatInput.value.trim();
    if (!msg) return;
    chatInput.value = '';
    appendMsg('You', msg);
    history.push({ role: 'user', content: msg });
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
      const cleanReply = reply.replace(/\[BOOKING_READY:[\s\S]*?\]/g, '').trim();
      appendMsg('Assistant', cleanReply || 'Booking details received!');
    } catch {
      appendMsg('Assistant', 'AI assistant abhi unavailable hai — baraye meharbani neeche booking form use karein.');
    } finally {
      chatSend.disabled = false;
    }
  });
})();
