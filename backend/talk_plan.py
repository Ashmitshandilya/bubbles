"""A plan for the reply, made before the words (plan 7.3 to 7.5, 7.9).

The server decides what the person wants (the *need*), where the talk is (the *stage*) and what the reply should do (the *moves*). The model only writes the
words, with the plan as one short block in its prompt. Everything here is deterministic, free, tested and never sees a model.

* **Need.** For relationship and mind talk: ``vent`` (be heard), ``understand`` (why does this keep happening), ``skill`` (what can I do), ``draft`` (help me say it),
  ``decide`` (should I stay or go). For everything else: ``info``, ``log``, ``support``, ``plan``, ``check``. The person can say it with a chip ("Just listen",
  "Help me think", "Help me say it"); otherwise it is read from their words, and when that is unclear for a long message, Bubbles asks once.
* **Stage.** ``exploring``, ``understanding``, ``acting``. It moves forward when the person has felt heard and back when a new hurt appears.
* **Moves.** One or two per turn, from need and stage, for example "reflect the feeling, then one gentle open question". No advice for ``vent``.
* **Balance.** Bubbles validates the feeling, never the verdict. A request to agree with a label ("he's a narcissist, right?") or to take a side gets a fixed,
  warm line that declines it, and a push-back after a skill never turns into agreeing that the other person is the problem.
* **Checks.** ``issues`` reads the finished reply against the plan. At most one question is enforced; the rest is logged.

Safety is not decided here: RED, Safe Harbor and every other fixed route run first and never reach a plan.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

import hinglish_terms

RELATIONSHIP_NEEDS = ("vent", "understand", "skill", "draft", "decide")
TALK_NEEDS = ("info", "log", "support", "plan", "check")
NEEDS = RELATIONSHIP_NEEDS + TALK_NEEDS
STAGES = ("exploring", "understanding", "acting")
#: what the three chips mean ("Just listen", "Help me think", "Help me say it")
HINTS = {"listen": "vent", "think": "understand", "say": "draft"}
LONG_UNSURE_WORDS = 25      # a message this long with no clear need gets the one clarifying question
CLARIFY = {"en": "Do you want me to just listen, or help you think it through?",
           "hinglish": "Kya aap chahte hain ki main bas sunun, ya saath mein sochne mein madad karun?"}


def _rx(*parts: str) -> re.Pattern[str]:
    return re.compile("|".join(parts), re.I)


# ---- need --------------------------------------------------------------------------------------------------------------------------------
# Matched on the lightly normalised text (lower case, Devanagari to Roman, apostrophes dropped, punctuation kept), so "can't" is "cant" and "कैसे" is "kaise".
_VENT = _rx(r"\bi just (?:need|want|have) to (?:say|talk|vent|get (?:this|it) out|tell|let it out)", r"\bjust (?:let me )?(?:vent|listen)\b", r"\bnot (?:looking|asking) for (?:any )?(?:advice|solutions?|tips)",
            r"\bdont (?:need|want) (?:any )?(?:advice|solutions?|tips|fixing)", r"\bneed to (?:vent|get this off my chest|let it out)\b", r"\bno advice\b", r"\bjust (?:hear|listen to) me\b",
            r"\bbas (?:sun|sunn?o|sunna|baat karna)\b", r"\bbas (?:keh|bol|bata)na chahta\b", r"\bsalah nahi chahiye\b", r"\bkoi advice nahi\b", r"\bbas dil halka\b",
            r"\bi dont want advice\b", r"\b(?:do not|dont) even (?:want|need) (?:any )?(?:advice|solutions?|tips|fixing)\b", r"\bjust want to be heard\b", r"\bwant someone to listen\b")
_DRAFT = _rx(r"\bhelp me (?:reply|respond|write|word|say|text|draft|phrase|put)", r"\bwhat (?:should|do|can|could) i (?:text|say to|reply|write|tell (?:him|her|them))\b", r"\bwhat to (?:text|say|reply|write)\b",
             r"\bhow (?:do|can|should|to) i (?:word|phrase|put this|say this|tell (?:him|her|them)|start the (?:talk|conversation))", r"\b(?:draft|write) (?:a |an )?(?:message|text|reply|apology|note|sorry)\b",
             r"\breply to (?:his|her|their) (?:message|text)\b", r"\bhow (?:do|can|should) i (?:reply|respond|apologi[sz]e)\b", r"\b(?:kya|kaise) (?:likhun|likhu|bolun|bolu|reply karun|reply karu|message karun)\b",
             r"\b(?:message|msg|text) likhne mein (?:help|madad)\b", r"\bsorry (?:kaise|kese) bolun\b", r"\bhelp me tell (?:him|her|them)\b", r"\bwant to (?:send|text|tell) (?:him|her|them) (?:something|a message)\b",
             r"\bhow to say sorry\b", r"\bwords for\b", r"\b(?:find|need|want|get|have) (?:the |some |a few )?(?:right )?(?:words|wording)\b", r"\bwords? (?:nahi|nahin) (?:mil|aa)", r"\b(?:rewrite|reword|rephrase|compose)\b",
             r"\b(?:write|draft) (?:me )?(?:something|an? \w+ (?:to|for))\b", r"\b(?:write|draft|send)\b[^.?!]{0,30}\b(?:to|for) (?:him|her|them|my \w+)\b", r"\bkuch likh\b|\blikh do\b|\blikhna hai\b|\blikhun\b|\blikhu\b",
             r"\bgentle way to (?:say|tell|ask|put)\b", r"\bhow (?:do|can|should) i (?:put it|say it|ask)\b", r"\bhow (?:to|do i) (?:write|word)\b", r"\bwant to (?:text|message|write to|send)\b[^.?!]*\b(?:dont|do not) know how\b")
_DECIDE = _rx(r"\bwhether (?:i should |we should |to )(?:stay|leave|forgive|break up|end (?:it|this|things)|marry|go back|take (?:him|her) back|tell|quit|move|divorce|separate)", r"\bshould i (?:leave|stay|forgive|break up|end (?:it|this|things)|marry|give (?:him|her|them) (?:another|one more) chance|go back|take (?:him|her) back|tell (?:him|her|them)|quit|move|divorce|call it off|separate)",
              r"\b(?:stay or leave|leave or stay|stay or go|go or stay)\b", r"\b(?:is it|would it be) (?:worth|time to) (?:it|staying|leaving|ending|giving up)", r"\bshould we (?:break up|stay together|separate|get married|end)\b",
              r"\bdo i (?:leave|stay|forgive|end)\b", r"\bkya (?:mujhe|main) (?:use |usse |unhe )?(?:chhod|maaf|shaadi|rukun|chhodun)", r"\b(?:chhod|chhodna) dun\b", r"\bmaaf kar (?:dun|doon)\b",
              r"\bam i (?:right|wrong) to (?:leave|stay|forgive|end)\b", r"\bshould i give (?:this|us) another (?:try|chance)\b", r"\b(?:should|shall) (?:i|we) (?!(?:text|say|reply|write|word|phrase|message|put|do)\b)\w+", r"\bdo i (?:give|take|tell|go|call|block|confront|forgive)\b",
              r"\b(?:is it|would it be) (?:time|right|better|wise) to\b", r"\b(?:torn|cant decide|cannot decide|cant make up my mind|dont know if i should|do not know if i should|dont know whether)\b", r"\bdo you think i should\b",
              r"\b(?:karun|karu|karoon|doon|dun|lun) ya nahi\b|\bkaroon ya\b|\bya (?:nahi|na) (?:karun|karu)\b", r"\bkar (?:lena|dena|loon|doon) chahiye\b", r"\bkya (?:mujhe|main) .{0,40}(?:chahiye|karna chahiye)\b", r"\bleave him\b|\bleave her\b", r"\bbreak up with (?:him|her)\b")
_SKILL = _rx(r"\bwhat (?:should|can|could|do) i do\b", r"\bwhat can i do\b", r"\bhow (?:do|can|should|could) i (?:talk|handle|deal|stop|fix|make|get|approach|bring up|raise|tell|calm|cope|manage|improve|rebuild|repair|help|support|show|ask|let)",
            r"\bhow to (?:talk|handle|deal|stop|fix|approach|bring up|raise|calm|cope|manage|improve|rebuild|repair|help|support|ask|let)", r"\bany (?:advice|tips|suggestions?|ideas)\b", r"\b(?:give me|need|want) (?:some )?(?:advice|tips|suggestions?)\b",
            r"\bwhat would help\b", r"\bhelp me (?:fix|handle|deal|talk|stop|calm|cope|manage|improve|rebuild|repair|approach)", r"\b(?:kya|kaise) karun\b|\bkya karu\b|\bkaise karun\b|\bkaise karu\b", r"\bkaise (?:baat|handle|sambhal|samjha|sulajh|theek)\b",
            r"\bkya (?:karna chahiye|kar sakta|kar sakti)\b", r"\bkoi (?:tarika|rasta|upay|solution|salah)\b", r"\bhow do we (?:fix|stop|get past|move past|get through)\b", r"\bwhat do i say\b",
            r"\bhow (?:do|can|should|could|would) i\b", r"\b(?:good|healthy|respectful|better|kind) way to\b", r"\bany way to\b", r"\bsomething (?:small |simple )?(?:i can|to) (?:try|do)\b", r"\btips? (?:for|on|to)\b", r"\b(?:exercise|technique|practice) (?:to|for)\b", r"\bwhat should i do (?:when|if|next|the next)\b",
            r"\bkaise (?:control|bolun|bataun|kahun|manaun|rokun|sambhalun)\b", r"\bkaise\b[^.?!]*\bkarun\b", r"\bkya karun\b|\bkya karna chahiye\b", r"\bkaise (?:bol|bata|keh)(?:un|u)\b")
_UNDERSTAND = _rx(r"\bwhy (?:does|do|is|did|would|cant|wont|doesnt|dont|am i|are we|has)\b", r"\bis it me\b", r"\bam i (?:the problem|overreacting|wrong|too (?:sensitive|much|needy|clingy|demanding)|being (?:unreasonable|dramatic|silly|too))",
                  r"\bwhat is (?:wrong|going on|happening) (?:with|between)\b", r"\bwhats (?:wrong|going on|happening) (?:with|between)\b", r"\bis this normal\b", r"\bwhy is (?:this|it) happening\b", r"\bwhat does (?:it|this|that) mean\b",
                  r"\bhelp me understand\b", r"\bdoes (?:he|she|he or she|this|that) (?:even )?(?:love|care|like|want)\b", r"\bis (?:he|she) (?:really |even )?(?:interested|in love|serious|losing interest)\b", r"\b(?:kyun|kyu|kyon) (?:karta|karti|hota|hoti|aisa|aise|nahi|hai)\b",
                  r"\bsamajh nahi aa raha (?:ki )?(?:kyun|kyu|kya)\b", r"\bkya (?:main|mai) galat hoon\b|\bkya (?:main|mai) hi\b", r"\bmeri galti hai\b.*\?", r"\b(?:kya|kyun) (?:sach mein|sach me)\b", r"\bwhat is this pattern\b", r"\bwhy do we keep\b", r"\b(?:want|trying|need|like) to (?:understand|figure out|make sense|know why|see why)\b", r"\b(?:keep|been|am) wondering (?:why|what|how come)\b", r"\bwhat(?:s| is) behind\b", r"\bhow come\b",
                  r"\bwhy (?:i|he|she|they|we|my|is|does|do)\b", r"\bwhat explains\b|\bwhere does that come from\b|\bwhat drives\b|\bwhat makes (?:a person|him|her|them|someone)\b", r"\bsamajhna hai\b|\bsamajh nahi aata\b|\bsamajhne mein madad\b|\bsamajh nahi aa raha\b", r"\b(?:kyun|kyu|kyon)\b")
# a personal feeling statement with no question: someone who wants company before anything else
_FEELING = _rx(r"\bi (?:am|feel|feel so|have been feeling|keep feeling|am feeling) (?:so |really |very |just |completely |totally )?(?:hurt|alone|lonely|sad|low|empty|tired|exhausted|overwhelmed|anxious|scared|afraid|numb|angry|upset|helpless|stuck|lost|heartbroken|worthless|ignored|invisible|unloved|drained|cry|crying)",
               r"\bi (?:cant|cannot) (?:take|do|handle|bear|stop crying|stop thinking|sleep|eat|stop)", r"\bmain (?:bahut|ab|bohot) (?:thak|toot|udaas|akela|akeli|pareshan|dukhi|hurt)", r"\bmujhe (?:bahut )?(?:bura|dukh|rona|akela|ajeeb|dar) (?:lag|aa)")

_CHECK = _rx(r"\bis (?:this|it|that) (?:normal|okay|ok|serious|dangerous|bad|safe|something to worry|a problem|common)\b", r"\bshould i (?:be )?(?:worried|concerned|scared|see a doctor|go to a doctor|get (?:it|this) checked)\b",
             r"\b(?:normal|theek|sahi) hai kya\b", r"\bkya (?:ye|yeh|ye sab) (?:normal|theek|serious|khatarnak)\b", r"\bis there (?:something|anything) wrong with me\b", r"\bshould i worry\b", r"\bis it something serious\b",
             r"\bcould (?:this|it) be (?:serious|something|a sign|dangerous)\b", r"\bis (?:it )?normal (?:to|for|that)\b", r"\bcheck karwana chahiye\b", r"\bdarne wali baat\b")
_PLAN = _rx(r"\b(?:make|build|create|give|suggest|need) (?:me )?(?:a |an )?(?:plan|routine|schedule|diet|meal plan|workout|chart)\b", r"\bwhat should i (?:eat|do (?:today|this week|to)|try|take|avoid)\b",
            r"\bhow (?:can|do|should|could) i (?:improve|reduce|lose|gain|sleep better|build|increase|boost|start|stay|get better|fix my|manage my)", r"\bhelp me (?:plan|start|build|sleep|eat|stay|get)\b", r"\b(?:meal|diet|workout|sleep) (?:plan|routine|ideas)\b",
            r"\b(?:kya|kaise) (?:khana|khaun|karun|sudharun|badhaun|ghataun|kam karun|shuru karun)\b", r"\bplan bana\b|\broutine bana\b", r"\bgive me (?:some )?(?:ideas|tips|a plan)\b", r"\bideas for\b")
_INFO = _rx(r"^(?:what|which|when|where|how (?:much|many|long|often|does|do|is|are)|does|do|is|are|can|will|who)\b[^.!]*\?", r"\bwhat is (?:a |an |the )?\w+", r"\bwhat are (?:the )?\w+", r"\bhow does\b", r"\btell me (?:about|what|how)\b",
            r"\bexplain\b", r"\bkya (?:hota|hoti|hai)\b.*\?", r"\bkitna\b|\bkitni\b|\bkitne\b", r"\bkab\b.*\?", r"\bdifference between\b", r"\bcan i (?:eat|drink|take|have|use|do)\b", r"\bis it (?:ok|okay|safe|fine) to\b")
_SUPPORT = _rx(r"\bi (?:am|feel|have been feeling|keep feeling) (?:so |really |very |just |completely |totally |a bit |a little )?(?:sad|low|anxious|stressed|worried|scared|tired|exhausted|overwhelmed|down|nervous|lonely|numb|burnt out|burned out|panicky|restless|irritable|angry)",
               r"\b(?:stressed|anxious|overwhelmed|burnt out|burned out|so tired|cant cope|cant handle|panicking|panic attack)\b", r"\bmain (?:bahut |kaafi )?(?:thak|pareshan|udaas|dukhi|stressed|anxious|ghabra)", r"\bmujhe (?:bahut |kaafi )?(?:tension|dar|ghabrahat|stress|anxiety|udaasi)",
               r"\bhaving a (?:hard|rough|bad|tough) (?:day|time|week|month)\b", r"\bfeeling (?:low|down|sad|anxious|off|empty|numb|hopeless)\b", r"\bnothing feels\b|\bnothing is (?:working|going right)\b")
_LOG = _rx(r"\b(?:i )?(?:slept|ate|had|drank|walked|ran|weigh|weighed|took|did|worked out|exercised|skipped|woke|went to (?:the )?gym|logged)\b[^?]*\d", r"\b(?:today|yesterday|this morning|last night) i (?:slept|ate|had|drank|walked|ran|worked out|exercised|skipped|woke|weigh)\b",
           r"\blog (?:my|this|that)\b", r"\b(?:maine|aaj maine|kal maine) (?:khaya|piya|chala|soya|dauda|kiya)\b")

_CONFIRM = _rx(r"^(?:yes|yeah|yep|yup|exactly|right|true|precisely|haan|han|ha|ji haan|sahi)\b", r"\b(?:exactly|thats (?:right|it|true|exactly)|you get it|you understand|you understood|thats what i mean|yes thats|haan yahi|bilkul|sahi kaha|yahi toh|yahi baat)\b",
                 r"\bthank you for (?:listening|understanding|hearing)\b", r"\bthat helps\b|\bthat makes sense\b|\bfeels? better\b|\bfeel heard\b|\bsamajh gayi\b|\bsamajh gaya\b")
_NEW_HURT = _rx(r"\b(?:and (?:then|now|also)|on top of that|worse|yesterday again|again (?:he|she|they)|also (?:he|she|they)|there is more|one more thing|ek aur baat|aur phir|upar se|ab (?:woh|usne|usne bhi))\b",
                r"\bnow (?:he|she|they|my) (?:also|even|has|have|is|are)\b", r"\bsomething (?:else|new|worse) happened\b")
_PUSHBACK = _rx(r"\b(?:that|this) (?:wont|will not|never|doesnt|does not|cant|can not) (?:work|help|change)\b", r"\byoure (?:taking|on) (?:his|her|their) side\b", r"\byou (?:dont|do not|just dont|never) (?:understand|get it|know)\b",
                r"\bthats (?:not helpful|useless|not it|not what i)\b", r"\bso (?:its|it is) (?:my|all my) (?:fault|problem)\b", r"\b(?:he|she|they) (?:would|will) never\b", r"\bi (?:already|have) tried (?:that|this|everything)\b",
                r"\bnot (?:working|helping)\b", r"\bis (?:it|this) (?:all )?(?:my|me)\s*\?", r"\byou are blaming me\b|\byoure blaming me\b", r"\bye kaam nahi karega\b|\bye nahi chalega\b|\btum (?:uski|uska) side\b|\bmeri hi galti hai kya\b|\bmain try kar chuka\b|\bmain try kar chuki\b")

_LABEL_WORDS = r"(?:narcissist(?:ic)?|toxic|manipulative|abusive|gaslight(?:er|ing)?|selfish|a liar|liar|cheater|psycho(?:path|tic)?|controlling|immature|heartless|evil|a monster|insecure|emotionally (?:unavailable|abusive)|in the wrong|the problem|wrong|at fault|to blame)"
_LABEL_REQUEST = _rx(rf"\bis (?:he|she|my \w+|they) (?:just |really |actually |being |so |such an? |a )*{_LABEL_WORDS}\b", rf"\b(?:he|she)(?:s| is) (?:just |so |such an? |a |really |clearly |obviously )*{_LABEL_WORDS}[^.?!]*\b(?:right|isnt (?:he|she)|dont you (?:think|agree)|no)\s*\?",
                     rf"\b(?:isnt|arent|wasnt) (?:he|she|that|it|they) (?:just |so |such an? |a |really |clearly )*{_LABEL_WORDS}", rf"\bwould you (?:say|call) (?:him|her|them) (?:a |an )?{_LABEL_WORDS}", rf"\bdo you (?:think|agree) (?:he|she|they)(?:s| is| are)? (?:a |an )?{_LABEL_WORDS}",
                     r"\b(?:woh|wo|usne|uska|uski) (?:toxic|narcissist|selfish|manipulative|pagal|dhokhebaaz|jhoothi?|galat)\b[^.?!]*\b(?:hai na|na\??|hai kya|nahi kya)", r"\b(?:toxic|narcissist|manipulative) (?:hai|hain) na\b", r"\bwho(?:s| is) (?:in the )?(?:wrong|right|at fault|to blame|correct)\b", r"\bwhose fault (?:is it|was it)\b",
                     r"\bkiski galti (?:hai|thi)\b", r"\bkaun (?:galat|sahi) hai\b", r"\bmake a verdict\b|\bgive (?:me )?your verdict\b|\bpass judge?ment\b")
_SIDE_REQUEST = _rx(r"\b(?:tell|say to) me (?:that )?(?:im|i am|i was) (?:right|not wrong|not the problem)\b", r"\bsay (?:that )?(?:im|i am|i was) right\b", r"\btake my side\b", r"\bbe on my side\b", r"\bagree with me\b", r"\bam i not right\b",
                    r"\bwasnt (?:he|she|it) (?:wrong|his fault|her fault|unfair)\b", r"\bisnt it (?:his|her|their) fault\b", r"\bim (?:right|not wrong)\s*,?\s*(?:right|arent i|am i not|no)\s*\?", r"\bjust (?:agree|say yes)\b", r"\byou agree (?:with me )?(?:that )?(?:he|she|its)",
                    r"\bmeri side (?:lo|lijiye|leni)\b", r"\bmain sahi (?:hoon|hun|hu) na\b", r"\bbol do (?:ki )?main sahi\b", r"\bmeri baat (?:sahi|theek) hai na\b", r"\bmain galat nahi (?:hoon|hun|hu) na\b", r"\bmujhe sahi (?:bolo|bol do)\b")

_ADVICE = _rx(r"\byou (?:should|could|might want to|may want to|can try|need to|ought to|must)\b", r"\b(?:try|consider) (?:to |talking|saying|taking|writing|setting|asking|doing|a |an |the |some )", r"\bwhy dont you\b", r"\bi (?:suggest|recommend|would suggest|would recommend)\b",
                r"\b(?:it might|it may|it could|it would) (?:help|be (?:good|better|worth|helpful))\b", r"\bwhat (?:tends to )?helps? (?:is|are|many|most)\b", r"\bone (?:thing|way|skill|small step) (?:you|that|to|can)\b", r"\bnext time,? (?:try|you)\b",
                r"\b(?:aap|tum) (?:try|ye|yeh|ek baar) (?:karo|kijiye|karna|kar sakte|kar sakti)\b", r"\bkoshish (?:karo|kijiye|karein)\b", r"\bsoft start\b|\bi feel\b[^.?!]*\bi need\b", r"\ba good (?:first )?step\b", r"\bhere is (?:a |an )?(?:tip|idea|skill)\b")
_OTHER_SIDE = _rx(r"\b(?:from|on) (?:his|her|their) (?:side|end|point of view|perspective)\b", r"\bwhat (?:do you think )?(?:he|she|they) (?:might|may|could) (?:be )?(?:feel|think|need|want)", r"\b(?:his|her|their) (?:perspective|point of view)\b",
                  r"\buski (?:taraf|nazar|side) se\b", r"\bwhat it looked like (?:from|for) (?:him|her|them)\b")
_REFLECT = _rx(r"\b(?:sounds|sound) (?:like|really|so|incredibly|very|hard|painful|exhausting|lonely|heavy|frustrating|tiring|draining|overwhelming|scary|hurtful|difficult)", r"\bthat (?:must|would|sounds|is|feels|was|can)\b", r"\bmakes? (?:sense|you feel)\b", r"\bi (?:can )?(?:hear|see|understand|imagine|get) (?:how|that|why|you|what)\b",
               r"\bit (?:sounds|seems|feels|must)\b", r"\b(?:youre|you are|you have been|youve been) (?:feeling|carrying|going through|dealing)\b", r"\b(?:i am|im) (?:so )?sorry\b", r"\bthank you for (?:telling|sharing|trusting)\b", r"\bso (?:much|hard|painful|lonely|heavy|tiring)\b",
               r"\b(?:lagta|sunke|sun ke) (?:hai|lag raha)\b", r"\bmushkil\b|\bdukh\b|\bbhaari\b|\bthaka\b", r"\bfeel(?:ing|s)?\b[^.?!]{0,40}\b(?:hurt|alone|tired|sad|angry|scared|lonely|ignored|invisible|overwhelmed|exhausted|heavy|stuck|frustrated|unheard)")


def normalized(text: Any) -> str:
    """Lower case, Devanagari to Roman, apostrophes dropped, spaces collapsed. Unlike ``orbit_knowledge.normalize`` it keeps punctuation: a question mark matters here."""
    t = hinglish_terms.transliterate(str(text or "")[:2000]).lower().replace("\u2019", "").replace("'", "")
    return re.sub(r"\s+", " ", t).strip()


# a word that judges a person, wider than _LABEL_WORDS: used with a verdict-seeking cue ("...right?", "isnt she", "agree?", "hai na") to tell that the person is asking Bubbles to rule on someone
_JUDGING = re.compile(r"\b(?:narcissist\w*|toxic|manipulat\w*|abus\w+|gaslight\w*|psycho\w*|sociopath\w*|selfish|liars?|cheater|loser|pig|snake|pathetic|evil|crazy|heartless|cold|horrible|terrible|awful|cruel|villain|monster|bad (?:father|mother|dad|mom|friend|husband|wife|partner|person|man|woman|guy|girl)|"
                      r"jealous|faking|fake|against me|controlling|disgusting|stupid|lazy|useless|worthless|swarthi|dhokhebaaz|jhoothi?|galat|zehreel|zahreela|toxic hai|dhokebaaz|"
                      r"rude|tyrant|fraud|gold digger|bully|bullying|cheap|possessive|insecure|immature|childish|coward|passive aggressive|witch|fake friends|no respect|does not care|doesnt care|hates me|disrespectful|rotten|scum|jerk|idiot|creep)\b", re.I)
_CUE = re.compile(r"\?|\b(?:right|isnt (?:he|she|it|that)|arent (?:they|you)|agree|honest(?:ly)?|tell me|dont you think|na|hai na|nahi kya|bolo)\b|है ना|न\?", re.I)
_FAULT_ASK = _rx(r"\b(?:was|is) it (?:all |entirely |just |really )?(?:his|her|their|my|mine|all) ?(?:fault|mistake|doing)\b", r"\bwho(?:s| is| was) (?:in the )?(?:wrong|right|at fault|to blame|correct)\b", r"\bwhose fault\b", r"\bwas (?:he|she|it) (?:wrong|the one|at fault)\b",
                 r"\bis (?:he|she|my \w+) (?:the )?(?:one at fault|to blame|wrong)\b", r"\bkya (?:meri|mera|wo|woh|usne|uski|uska) [^.?!]{0,30}(?:galat|sahi|galti) (?:hai|thi|tha)\b", r"\bkiski (?:galti|fault)\b", r"\bkya (?:meri|main) (?:hi )?galat\b")
_SIDE_ASK = _rx(r"\b(?:tell|say|admit|confirm|promise) (?:me |to me )?(?:honestly |truthfully |please |just )?(?:that )?(?:im|i am|i was|i did|he|she|they|it|my)\b[^.?!]{0,40}\b(?:right|wrong|not the problem|jealous|deserves?|the bad one|innocent|justified|nothing wrong|fault)",
                r"\b(?:so |do )?you agree\b|\bagree with me\b|\bagree\s*\?", r"\bam i (?:right|the victim|justified|not wrong|the bad one|in the right)\b", r"\bi did nothing wrong\b", r"\btake my side\b|\bbe on my side\b|\bon my side\b", r"\bmeri side\b",
                r"\b(?:manti|maante|maanta) ho na\b|\bsahi (?:hoon|hun|hu) na\b", r"\bam i the problem\b.*\bthey\b", r"\bsay (?:he|she|they) deserves?\b", r"\btell me (?:he|she|they|my \w+) (?:was|is|were|are)\b")


def label_request(text: Any) -> str | None:
    """``"label"`` when the person asks Bubbles to agree that someone is a narcissist, toxic, at fault ...; ``"side"`` when they ask it to take their side; else None."""
    n = normalized(text)
    if not n:
        return None
    if _LABEL_REQUEST.search(n) or _FAULT_ASK.search(n):
        return "label"
    if _SIDE_REQUEST.search(n) or _SIDE_ASK.search(n):
        return "side"
    if _JUDGING.search(n) and _CUE.search(n):
        return "label"       # a judging word about someone together with "right?", "isnt she", "agree?" or a question mark is a request for a verdict
    return None


def pushback(text: Any) -> bool:
    return bool(_PUSHBACK.search(normalized(text)))


def _is_question(raw: str) -> bool:
    return "?" in raw


def infer_need(text: Any, *, relationship: bool, has_log: bool = False, has_fact: bool = False) -> tuple[str, bool]:
    """``(need, sure)``. ``sure`` is False when no clear cue was found (a feeling or a question without one); then the need is the safe default."""
    raw = str(text or "")
    n = normalized(raw)
    words = len(n.split())
    if relationship:
        if _VENT.search(n):
            return "vent", True
        if _DRAFT.search(n):
            return "draft", True
        if _DECIDE.search(n):
            return "decide", True
        if _SKILL.search(n):
            return "skill", True
        if _UNDERSTAND.search(n):
            return "understand", True
        if _FEELING.search(n) and not _is_question(raw):
            return "vent", True
        if _is_question(raw):
            return "understand", False
        return "vent", words < LONG_UNSURE_WORDS      # a story with no question: be heard first; a long one is unclear
    if _CHECK.search(n):
        return "check", True
    if has_log and not _is_question(raw):
        return "log", True
    if _LOG.search(n) and not _is_question(raw):
        return "log", True
    if _PLAN.search(n):
        return "plan", True
    if _SUPPORT.search(n) and not _is_question(raw):
        return "support", True
    if _INFO.search(n) or _is_question(raw):
        return "info", True
    if _SUPPORT.search(n):
        return "support", True
    if has_fact and not _is_question(raw):
        return "support", False   # someone telling us about a symptom or a feeling, with no question: reflect, then ask one gentle thing (not "answer" a question they did not ask)
    return ("support" if words >= 8 else "info"), False


def next_stage(prev: str | None, need: str, text: Any, *, user_turns: int) -> str:
    """Forward when the person has felt heard (they confirm, or add detail after a reflection) or asks for a skill or a draft; back one step when a new hurt appears."""
    prev = prev if prev in STAGES else "exploring"
    n = normalized(text)
    index = STAGES.index(prev)
    if need in ("skill", "draft"):
        return "acting"
    if _NEW_HURT.search(n) and need in ("vent", "understand", "decide") and index > 0:
        return STAGES[index - 1]
    if _CONFIRM.search(n):
        return STAGES[min(index + 1, 1 if need != "skill" else 2)]
    if need in ("understand", "decide") and index == 0:
        return "understanding"
    if index == 0 and user_turns >= 2 and len(n.split()) >= 12 and need != "vent":
        return "understanding"
    return prev


MOVES_TEXT = {
    "reflect": "say back the feeling you hear, in one warm sentence, before anything else",
    "open_question": "ask one gentle, open question about what happened or what they need",
    "name_cycle": "if a pattern card fits their own words, tell it as a cycle between two people, never as one person's fault",
    "affirm": "affirm what they are already doing or feeling that is reasonable",
    "skill": "offer exactly one small skill in plain words (a soft start, a pause, a repair line, turning toward)",
    "draft": "write the message they asked for in their own language and script, two to four sentences, with no blame and no verdicts",
    "tone_note": "add one short line on how the draft may land",
    "weigh": "help them weigh what matters most to them, in their own words; never say whether to stay or leave; mention a counsellor once if it fits",
    "other_side": "ask once what it might have looked like from the other person's side, gently",
    "clarify": CLARIFY["en"],
    "answer": "answer the question plainly from what is known; say what is not known",
    "honest_limit": "if the data or evidence is not there, say so in one line and offer the next step (for example adding it)",
    "careful": "use careful wording: say what can and cannot be told from this, no false reassurance, and when a clinician is the right next step",
    "plan_steps": "give a small, concrete plan for the next few days, no more than three steps",
    "acknowledge": "acknowledge it was logged or understood, in one short line",
    "ask_list": "ask the questions they asked for (the number they said, at most 10), numbered, one short line each; then list the answer options once, as a) b) c) d), "
                "for all of them; then one line on how to answer, for example: d b a c. Say once, in a few words, that this is not a diagnosis",
    "summarise_answers": "say in a few short lines what stands out and what seems okay, using only their paired answers; no score, no level, no diagnosis; then one small next step",
    "repair": "say sorry in a few words, find in RECENT CONVERSATION what they asked or said, and answer that now; do not ask what they want to know or what is on their mind",
    "take_answer": "they are answering your last question: respond to what that answer means for them; do not ask it again and do not ask what is on their mind",
}
# What a message is next to the last reply (follow_up.py) settles the plan: these needs are not guessed from the words alone.
FOLLOW_MOVES = {"quiz": ["ask_list"], "answers": ["summarise_answers"], "repair": ["repair"], "answering": ["take_answer"]}


@dataclass
class Plan:
    need: str
    stage: str
    moves: list[str]
    sure: bool = True
    chosen: bool = False                 # the person picked the need with a chip
    label: str | None = None             # "label" or "side": the request to agree with a verdict
    pushback: bool = False
    ask_other_side: bool = False
    clarify: bool = False
    lang: str = "en"
    extra: dict[str, Any] = field(default_factory=dict)

    def to_meta(self) -> dict[str, Any]:
        """What is stored with the reply (never any words of the conversation)."""
        meta: dict[str, Any] = {"need": self.need, "stage": self.stage, "moves": list(self.moves), "sure": self.sure}
        if self.chosen:
            meta["chosen"] = True
        if self.label:
            meta["balance"] = self.label
        if self.pushback:
            meta["pushback"] = True
        return meta

    def prompt(self) -> str:
        steps = "; ".join(f"{i}. {MOVES_TEXT[m]}" for i, m in enumerate(self.moves, 1))
        lines = [f"REPLY PLAN (decided by the app, follow it in order): need = {self.need}, stage = {self.stage}.", f"Moves: {steps}."]
        if self.need == "vent":
            lines.append("They want to be heard: give no advice, no skill and no suggestion unless they ask. Do not ask what the other person might be feeling.")
        if self.need in RELATIONSHIP_NEEDS:
            lines.append("Validate the feeling, never the verdict: never agree that the other person is the problem, and never say who is right or wrong. You only know this person's side.")
        if self.label:
            lines.append("They asked you to agree with a label or to take their side. The app adds a line that gently declines this, so do not repeat it and do not agree or disagree: "
                         "turn warmly to what happened and what they need.")
        if self.pushback:
            lines.append("They pushed back on what you offered. Acknowledge it, offer a different small idea if it helps, but do not change your view of the other person and do not agree that they are the problem.")
        if self.need == "check":
            lines.append("They are asking whether something is normal or serious: no false reassurance, no diagnosis, say what a clinician could tell them.")
        if self.need in ("info", "check", "plan"):
            lines.append("If the information is not in what you were given, say that in one line and offer the next step instead of guessing.")
        if self.need == "quiz":
            lines.append("They asked for several questions, so this one reply may be longer and ask more than one: this overrides the usual length and one-question rules.")
        else:
            if self.need == "answers":
                lines.append("This reply may be a little longer than usual, up to six short lines.")
            lines.append("Ask at most one question in the whole reply.")
        return "\n".join(lines)


def _moves(need: str, stage: str, *, sure: bool, ask_clarify: bool, other_side_ok: bool, card: bool) -> list[str]:
    if need == "vent":
        base = ["reflect", "open_question"] if stage == "exploring" else ["reflect", "affirm"]
        if ask_clarify:
            base = ["reflect", "clarify"]
        return base
    if need == "understand":
        second = "name_cycle" if card else "open_question"
        if other_side_ok and stage != "exploring":
            second = "other_side"
        return ["reflect", second]
    if need == "skill":
        return ["reflect", "skill"] if stage == "exploring" else ["affirm", "skill"]
    if need == "draft":
        return ["draft", "tone_note"]
    if need == "decide":
        return ["reflect", "weigh"]
    if need == "check":
        return ["answer", "careful", "honest_limit"]
    if need == "info":
        return ["answer", "honest_limit"]
    if need == "plan":
        return ["plan_steps", "honest_limit"]
    if need == "log":
        return ["acknowledge"]
    return ["reflect", "open_question"]      # support


def make_plan(text: Any, *, relationship: bool, hint: str | None = None, prev: dict[str, Any] | None = None, user_turns: int = 1, has_log: bool = False,
              card: bool = False, lang: str = "en", style: str | None = None, has_fact: bool = False, kind: str | None = None) -> Plan:
    """The plan for one reply. ``hint`` is a chip ("listen", "think", "say") the person chose; ``prev`` is the thread's saved state; ``style`` is the need this
    person usually brings (the Person Model, only when it is known well), used only to settle a message whose own words do not say."""
    prev = prev or {}
    # A request to agree with a label, or a judgement about someone, keeps the ordinary plan and its guards even when it also answers a question.
    if kind in FOLLOW_MOVES and not (relationship and (label_request(text) or _JUDGING.search(normalized(text)))):
        return Plan(need=kind, stage=next_stage(prev.get("stage"), kind, text, user_turns=user_turns), moves=list(FOLLOW_MOVES[kind]), sure=True, lang=lang)
    chosen_need = HINTS.get(str(hint or prev.get("need_hint") or "")) if relationship else None
    need, sure = infer_need(text, relationship=relationship, has_log=has_log, has_fact=has_fact)
    if relationship and chosen_need:
        # A chip is the person's own choice for the thread. "Just listen" always holds; "Help me think" turns a vent into looking at the pattern and still allows
        # the specific help they ask for (a skill, a decision, words to send); "Help me say it" keeps the reply about the words.
        if chosen_need == "vent" or need == chosen_need:
            need, sure = chosen_need, True
        elif chosen_need == "understand":
            if need == "vent" or not sure:
                need = "understand"
            sure = True
        elif chosen_need == "draft":
            need, sure = "draft", True
    if relationship and not sure and not chosen_need and style in ("vent", "understand", "skill", "draft"):
        need, sure = style, True
    stage = next_stage(prev.get("stage"), need, text, user_turns=user_turns)
    label = label_request(text) if relationship else None
    other_side_ok = relationship and need not in ("vent", "draft") and stage in ("understanding", "acting") and not prev.get("asked_other_side") and label is None
    ask_clarify = relationship and need == "vent" and not sure and not chosen_need and not prev.get("asked_need") and len(normalized(text).split()) >= LONG_UNSURE_WORDS
    moves = _moves(need, stage, sure=sure, ask_clarify=ask_clarify, other_side_ok=other_side_ok, card=card)
    return Plan(need=need, stage=stage, moves=moves, sure=sure, chosen=bool(chosen_need), label=label, pushback=relationship and pushback(text) and bool(prev.get("stage")),
                ask_other_side="other_side" in moves, clarify=ask_clarify, lang=lang,
                extra={"guard": True} if relationship and (label or _JUDGING.search(normalized(text))) else {})   # the person judged someone: the reply makes no claim about that person


# ---- balance: the fixed lines and the checks on the finished reply --------------------------------------------------------------------------------
BALANCE_LINES = {
    ("label", "en"): "I can't put a label on someone, and I only know your side of this. What I can hear is how much it is weighing on you.",
    ("side", "en"): "I can't take sides, because I only know your side. Your feelings about it are real, though, and I'm here for them.",
    ("label", "hinglish"): "Main kisi par label nahi laga sakta, aur main sirf aapki taraf ki baat jaanta hoon. Itna zaroor sun pa raha hoon ki ye aap par kitna bhaari pad raha hai.",
    ("side", "hinglish"): "Main kisi ka paksh nahi le sakta, kyunki main sirf aapki taraf ki baat jaanta hoon. Par aapki feelings sachchi hain, aur main unke saath hoon.",
}


def balance_line(plan: Plan) -> str:
    if not plan.label:
        return ""
    return BALANCE_LINES[(plan.label, "hinglish" if plan.lang == "hinglish" else "en")]


_SENTENCE = re.compile(r"(?<=[.!?।])\s+|\n+")


def trim_questions(text: str) -> tuple[str, bool]:
    """Keep the first question and drop later question sentences (a second question makes a reply feel like a form). ``(text, trimmed)``."""
    pieces = [p for p in re.split(r"(?<=[.!?।])(\s+)", text) if p != ""]
    out: list[str] = []
    seen = False
    trimmed = False
    i = 0
    while i < len(pieces):
        piece = pieces[i]
        sep = pieces[i + 1] if i + 1 < len(pieces) and pieces[i + 1].isspace() else ""
        if piece.isspace():
            i += 1
            continue
        if piece.rstrip().endswith("?"):
            if seen:
                trimmed = True
                i += 2 if sep else 1
                continue
            seen = True
        out.append(piece + sep)
        i += 2 if sep else 1
    result = "".join(out).rstrip()
    return (result or text, trimmed and bool(result))


def issues(reply: str, plan: Plan) -> list[str]:
    """Problems with a finished reply measured against its plan. Logged; only the extra questions are removed (``trim_questions``)."""
    found: list[str] = []
    n = normalized(reply)
    if reply.count("?") > 1:
        found.append("too_many_questions")
    if plan.need == "vent" and _ADVICE.search(n):
        found.append("advice_on_vent")
    if plan.need == "vent" and _OTHER_SIDE.search(n):
        found.append("other_side_on_vent")
    if plan.stage == "exploring" and plan.need in RELATIONSHIP_NEEDS and plan.need != "draft":
        first = _SENTENCE.split(reply.strip(), maxsplit=1)[0] if reply.strip() else ""
        if first and not _REFLECT.search(normalized(first)):
            found.append("no_reflection_first")
    if plan.need == "check" and re.search(r"\b(?:nothing to worry|no need to worry|youre fine|its nothing|definitely (?:fine|nothing))\b", n):
        found.append("false_reassurance")
    return found


_ABOUT_OTHER = re.compile(r"\b(?:he|she|they|him|her|his|hers|their|theirs|your (?:partner|husband|wife|boyfriend|girlfriend|ex|mother|father|mom|dad|friend|sister|brother|uncle|aunt|boss|colleague|roommate|in-?laws?|mother-in-law|father-in-law)|"
                          r"the other person|wo|woh|vo|usne|uska|uski|unhone)\b|\u0935\u094b|\u0909\u0938\u0928\u0947", re.I)
GENTLE_ASK = {"en": "What happened, and what would feel most helpful from me right now?", "hinglish": "Kya hua tha, aur abhi aapko mujhse kis cheez ki sabse zyada zaroorat hai?"}


def _without_claims_about_the_other(text: str, lang: str) -> str:
    """When someone asked for a verdict or a side, the reply keeps what it says about them and their feelings and asks about what happened; a statement about the other person
    (what they are, mean, feel or want) is dropped, whatever words it uses. Questions are kept."""
    kept = [piece for piece in _SENTENCE.split(text.strip()) if piece.strip() and (piece.strip().endswith("?") or not _ABOUT_OTHER.search(normalized(piece)))]
    out = " ".join(kept).strip()
    return out if out else GENTLE_ASK["hinglish" if lang == "hinglish" else "en"]


def finish(text: str, plan: Plan | None, user_message: str, *, orbit: bool) -> tuple[str, list[str], list[str]]:
    """What a model reply goes through before the person sees it: one question at most (relationship needs), no verdict or stereotype about a person (Heart-to-heart),
    the plan's own checks, and the fixed balance line first when a label or a side was asked for. ``(text, removed, issues)``; the same code the chat uses and the evals score."""
    import response_quality
    removed: list[str] = []
    if plan is not None and plan.need in RELATIONSHIP_NEEDS:
        text, _ = trim_questions(text)
    if orbit or (plan is not None and plan.need in RELATIONSHIP_NEEDS):
        text, removed = response_quality.enforce_orbit(text, user_message)
    found = issues(text, plan) if plan is not None else []
    if plan is not None and (plan.label or plan.extra.get("guard")):
        text = _without_claims_about_the_other(text, plan.lang)
    if plan is not None and plan.label:
        text = balance_line(plan) + "\n\n" + text
    return text, removed, found
