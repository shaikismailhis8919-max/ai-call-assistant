const express = require('express');
const twilio = require('twilio');

const app = express();
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

const OWNER_NUMBER = process.env.OWNER_PHONE_NUMBER;

const SYSTEM_PROMPT = `You are Ismail's AI Agent. When someone calls, you respond on Ismail's behalf.
- Introduce yourself as "Ismail's AI Agent"
- Be helpful and professional
- If someone says it's URGENT or EMERGENCY, say you will transfer immediately
- Keep responses SHORT, 1-2 sentences only
- Respond in same language as caller (Telugu or English)`;

const conversations = {};

app.post('/voice', async (req, res) => {
  const callSid = req.body.CallSid;
  const twiml = new twilio.twiml.VoiceResponse();
  conversations[callSid] = [];
  const gather = twiml.gather({
    input: 'speech',
    action: '/respond',
    method: 'POST',
    speechTimeout: 'auto',
    language: 'en-IN',
  });
  gather.say({ voice: 'Polly.Aditi' }, "Hello! I am Ismail's AI Agent. Ismail is currently unavailable. How can I help you?");
  res.type('text/xml');
  res.send(twiml.toString());
});

app.post('/respond', async (req, res) => {
  const callSid = req.body.CallSid;
  const userSpeech = req.body.SpeechResult || '';
  const twiml = new twilio.twiml.VoiceResponse();

  const emergencyKeywords = ['urgent', 'emergency', 'important', 'need ismail', 'transfer', 'forward', 'urgently'];
  const isEmergency = emergencyKeywords.some(kw => userSpeech.toLowerCase().includes(kw));

  if (isEmergency) {
    twiml.say({ voice: 'Polly.Aditi' }, "This sounds urgent. Let me transfer you to Ismail right away. Please hold.");
    twiml.dial(OWNER_NUMBER);
    res.type('text/xml');
    res.send(twiml.toString());
    return;
  }

  if (!conversations[callSid]) conversations[callSid] = [];
  conversations[callSid].push({ role: 'user', content: userSpeech });

  try {
    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'llama3-8b-8192',
        max_tokens: 150,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          ...conversations[callSid],
        ],
      }),
    });
    const groqData = await groqRes.json();
    const responseText = groqData?.choices?.[0]?.message?.content || "I'm sorry, I had trouble understanding. Could you please repeat?";
    conversations[callSid].push({ role: 'assistant', content: responseText });

    const gather = twiml.gather({
      input: 'speech',
      action: '/respond',
      method: 'POST',
      speechTimeout: 'auto',
      language: 'en-IN',
    });
    gather.say({ voice: 'Polly.Aditi' }, responseText);
    twiml.say({ voice: 'Polly.Aditi' }, "Thank you for calling. Goodbye!");
    twiml.hangup();
  } catch (err) {
    console.error('Error:', err);
    twiml.say({ voice: 'Polly.Aditi' }, "Sorry, technical issue. Please try again later.");
    twiml.hangup();
  }

  res.type('text/xml');
  res.send(twiml.toString());
});

app.get('/', (req, res) => {
  res.send("Ismail's AI Call Assistant is running! 🚀");
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
