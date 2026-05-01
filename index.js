const express = require('express');
const twilio = require('twilio');
const { ElevenLabsClient } = require('@elevenlabs/elevenlabs-js');
const Anthropic = require('@anthropic-ai/sdk');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const elevenlabs = new ElevenLabsClient({ apiKey: process.env.ELEVENLABS_API_KEY });

const OWNER_NAME = "Ismail";
const OWNER_NUMBER = process.env.OWNER_PHONE_NUMBER;
const TWILIO_NUMBER = process.env.TWILIO_PHONE_NUMBER;

const SYSTEM_PROMPT = `You are Ismail's AI Agent. When someone calls, you respond on Ismail's behalf.

Your behavior:
- Introduce yourself as "Ismail's AI Agent"
- Be helpful and professional
- If someone says it's URGENT or they NEED to speak to Ismail directly, tell them you will forward the call immediately
- Keep responses SHORT (1-2 sentences max) since this is a phone call
- Speak naturally like a real assistant

Important keywords that trigger call forward: "urgent", "emergency", "important", "need ismail", "transfer", "forward"

Always respond in the same language the caller uses (Telugu or English).`;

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
    const aiResponse = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 150,
      system: SYSTEM_PROMPT,
      messages: conversations[callSid],
    });
    const responseText = aiResponse.content[0].text;
    conversations[callSid].push({ role: 'assistant', content: responseText });
    const gather = twiml.gather({
      input: 'speech',
      action: '/respond',
      method: 'POST',
      speechTimeout: 'auto',
      language: 'en-IN',
    });
    gather.say({ voice: 'Polly.Aditi' }, responseText);
    twiml.say({ voice: 'Polly.Aditi' }, "I didn't catch that. Thank you for calling. Goodbye!");
    twiml.hangup();
  } catch (err) {
    twiml.say({ voice: 'Polly.Aditi' }, "Sorry, I had a technical issue. Please try again later.");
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
