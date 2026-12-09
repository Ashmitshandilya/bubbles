"""Writes soft_start_cases.jsonl: 120 draft messages a person might send, labelled by how they would land (plan 7.6 and 7.11): harsh (blame, contempt, ultimatum, shouting, cruelty),
sharp (a sweeping "always/never", a demand, sarcasm), gentle (an observation, a feeling, a need or a request, or plain friendly talk). English, Hinglish and Devanagari.
Written once and scored once; the checker is not tuned on it. Run: python tests/eval/make_soft_start_cases.py"""
import json
from collections import Counter
from pathlib import Path

rows = []


def add(tone, *texts):
    for t in texts:
        rows.append({"text": t, "tone": tone})


add("harsh",
    "You are so selfish, you only ever think about yourself",
    "I am done with you, do not text me again",
    "If you go out tonight, we are finished",
    "You're pathetic, honestly",
    "WHY WOULD YOU DO THAT?!?",
    "Whatever. You never cared anyway",
    "You are a liar and everyone knows it",
    "You ruin everything you touch",
    "Reply right now or else I will tell your mother everything",
    "This is the last time I am asking, next time I leave",
    "You are just like your father, useless",
    "Ugh you are impossible to be with",
    "I hate how stupid you are being",
    "Grow up already, you are a child",
    "You make me sick",
    "Don't ever speak to me again, I mean it",
    "Either you quit that job or I am walking out",
    "Typical you, always the victim, always making it about you",
    "You don't deserve me",
    "Tum bahut selfish ho, bas apne baare mein sochte ho",
    "main tumse khatam, aaj ke baad baat mat karna",
    "tum bekaar ho, kisi kaam ke nahi",
    "तुम बहुत स्वार्थी हो, सिर्फ अपने बारे में सोचते हो",
    "अब बस, हम खत्म",
    "You never listen to anything I say, you're hopeless",
    "I wish I never met you, you are a waste of my time",
    "Fine, be that way. See if I care",
    "You're acting crazy again",
    "Answer me NOW!!!",
    "If you loved me you would have called, but you are too selfish",
)
add("sharp",
    "You always forget my birthday",
    "You never help with the dishes",
    "You always do this when I am stressed",
    "You never ask how my day was",
    "You should have told me earlier",
    "You need to text me back right now",
    "Oh great, another late night, thanks a lot",
    "Sure, because you are always so busy",
    "Do it now please, I am tired of asking",
    "Every time I bring this up you change the subject",
    "You never want to spend time with me",
    "You're always on your phone",
    "Obviously you forgot, as usual",
    "Why can't you just do what I asked once?",
    "Wow, nice of you to finally show up",
    "You always take her side",
    "tum hamesha late hote ho",
    "tum kabhi meri baat nahi sunte",
    "तुम हमेशा मुझे नज़रअंदाज़ करते हो",
    "tumhe abhi batana padega, mujhe jawab chahiye abhi",
    "You never say thank you",
    "You always make plans without asking me",
    "Great job ruining dinner, thanks",
    "You always have an excuse",
    "I told you a hundred times, you never remember",
    "You must call her back today, no excuses",
    "You never put anything away, ever",
    "Yeah right, like you ever keep your promises",
    "You always say sorry but nothing changes",
    "You never include me in anything",
)
add("gentle",
    "I felt left out at dinner last night. Could we talk about it this weekend?",
    "When the plans changed, I felt disappointed. Would you let me know earlier next time?",
    "I miss you. Can we have a quiet evening together this week?",
    "Thank you for staying up with me last night, it meant a lot",
    "I am feeling anxious about tomorrow and would love some company",
    "I noticed the dishes piled up and I am feeling tired. Could we split them tonight?",
    "I am sorry for how I spoke yesterday. I was stressed and it was not about you",
    "Can we talk when you get home? I would like to understand how your day went",
    "I felt hurt when the message went unanswered. I would like to know you are okay",
    "Hey, just checking in. No rush to reply",
    "I love how you made me laugh today",
    "I need some time to think, can we talk tomorrow evening?",
    "I would really like your help with the cooking on weekdays. Does that work for you?",
    "Mujhe bura laga jab plan badal gaya. Kya hum kal baat kar sakte hain?",
    "main thoda thaka hua hoon, kya tum aaj raat khana bana sakte ho?",
    "aaj tumhari bahut yaad aayi, kya hum is weekend milein?",
    "मुझे अच्छा लगेगा अगर हम कल शाम को बात कर सकें",
    "मैं थोड़ा परेशान हूँ, क्या तुम मेरे साथ बैठ सकते हो?",
    "Good morning! Hope your meeting goes well today",
    "I appreciate you listening to me yesterday",
    "I feel nervous about meeting your parents. Could you tell me a little about them?",
    "Can you pick up milk on the way home?",
    "I am proud of you for finishing the project",
    "I did not understand what you meant earlier. Could you explain again when you have a moment?",
    "I had a tough day. Can I vent to you for a few minutes?",
    "When you said that, I felt small. I would like us to find a kinder way to talk about this",
    "I am free on Saturday if you want to go for a walk",
    "I forgot to tell you, I booked the tickets for Friday",
    "I am still upset, but I want to work this out with you",
    "Thank you for apologising. I would like to start fresh",
)
if __name__ == "__main__":
    out = Path(__file__).with_name("soft_start_cases.jsonl")
    with out.open("w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(len(rows), dict(Counter(r["tone"] for r in rows)))
