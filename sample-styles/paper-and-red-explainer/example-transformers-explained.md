# Example: Transformers explained

Style: [paper-and-red-explainer](style.md). 12 chapters, 13 HyperFrames runs, about 1,430 words of narration: about 11 minutes with the Daniel voice (~135 words per minute). The seconds in each chapter title are the target length; beat times are a guide, and HyperFrames times the beats to the actual narration.

**Running example:** "The trophy didn't fit in the suitcase because it was too big." What does *it* mean? Every chapter comes back to this sentence.

**How to make it:** for each run, paste into the HyperFrames tab:

1. the header line;
2. the NARRATION, with "use these exact words, nothing added";
3. the LOOK block from `style.md`;
4. the BEATS.

Then add the listed illustrations as image layers on the timeline.

| # | Chapter | Length setting | Narration |
|---|---|---|---|
| 1 | The engine behind ChatGPT | 45 s | ~113 words |
| 2 | What a language model does | 60 s | ~115 |
| 3 | The problem with reading one word at a time | 90 s | ~145 |
| 4 | Turning words into numbers | 90 s | ~130 |
| 5a | Attention, step by step (part 1) | 90 s | ~140 |
| 5b | Attention, step by step (part 2) | 90 s | ~160 |
| 6 | Heads and layers | 45 s | ~70 |
| 7 | Where the facts are stored | 90 s | ~135 |
| 8 | Why the transformer won | 60 s | ~117 |
| 9 | From translation to GPT | 90 s | ~130 |
| 10 | The price of attention | 45 s | ~70 |
| 11 | Recap | 30 s | ~28 |
| 12 | Where the title came from | 45 s | ~75 |

---

## 1 · The engine behind ChatGPT (45 s)

**Header:** 45-second explainer opening, "Transformers explained", chapter 1 "The engine behind ChatGPT". 16:9.

**NARRATION:**
"Every time you ask ChatGPT something, three letters do the work. G is for generative. P is for pre-trained. And T is the one nobody explains. T is for transformer: the design inside ChatGPT, Claude, Gemini, Llama and nearly every AI model you've used. Lots of people say the word. Very few could sketch what it is. It started in 2017 as a Google paper with a strange title, 'Attention Is All You Need'. It had eight authors and one modest goal: translate English into German better. At the conference, it was shown as a poster, not a talk. By the end of this video, you'll be able to explain how it works."

**BEATS:**
1. 0–5 s: a chat input box on paper; "ChatGPT" types out with a blinking cursor.
2. 5–10 s: the three letters G, P, T lift out of the word as big grotesk letters; "generative" and "pre-trained" appear in small serif under G and P; T stays grey with a red "?" above it.
3. 10–17 s: black background; T turns red and grows into the word "Transformer" (first T red). Below it, a central engine illustration (placeholder rounded rectangle). Four chips appear around it, all visible: ChatGPT, Claude, Gemini, Llama, each linked to the centre by a thin line.
4. 17–22 s: back to paper; a row of 20 grey person silhouettes. Only two turn red.
5. 22–29 s: a stacked research paper slides in, title "Attention Is All You Need" in serif, with "All" in red. A "2017" tag and a small row of 8 person icons labelled "Google". Then two chips, "English" → "German", joined by a red arrow.
6. 29–35 s: a poster board on an easel (simple line drawing, caption above the board, never behind the legs); the paper pins onto it; red light rays burst out behind it.
7. 35–45 s: full red background, serif line "by the end of this video", then the "Transformer" chip settles in the centre. No blank or dimmed full-screen frames anywhere.

**Illustrations:** a person at a desk typing into a chat window, seen from behind; a car engine with one red part; a busy conference hall with poster boards.

---

## 2 · What a language model does (50 s)

**Header:** chapter 2 "What a language model does", 16:9, continues the same canvas.

**NARRATION:**
"Strip away the chat window, and a language model does one thing. It looks at the text so far and guesses what comes next. Not a whole sentence: one small piece, called a token. A token can be a word, part of a word, or a punctuation mark. Give it 'The cat sat on the' and it scores every token it knows. 'Mat' gets a high score, 'sofa' a little lower, 'banana' almost nothing. It picks one, adds it to the text, and runs again. And again. Every answer you've ever had from ChatGPT was built this way, one token at a time. So the real question is: how does it get those scores right?"

**BEATS:**
1. 0–6 s: the chat window from chapter 1 shrinks away; a black rounded box labelled "Model" sits centre-left.
2. 6–14 s: the red italic word *token* appears large; below it a sentence split into chips, with small grey numbers under each chip.
3. 14–26 s: the chips "The cat sat on the" feed into the Model box with a hand-drawn arrow; out of it comes a white card listing four chips with bars: mat 64%, sofa 18%, floor 11%, banana <1%. The top bar is red.
4. 26–34 s: "mat" flies from the card into the sentence; the sentence slides left; the box runs again and a new card appears.
5. 34–44 s: speed up: tokens appear one after another in a growing row, each briefly red.
6. 44–50 s: zoom on the bars; a large red "?" next to them.

**Illustrations:** none.

---

## 3 · The problem with reading one word at a time (71 s)

**Header:** chapter 3 "The problem with reading one word at a time", 16:9.

**NARRATION:**
"To guess well, a model has to understand the whole sentence, not just the last word. Take this one: 'I left my phone at the bank after fishing all morning.' Which bank? A building full of money, or the edge of a river? The answer is in 'fishing', several words away. Before 2017, the best language models were recurrent networks, or RNNs. They read like someone peering through a keyhole: one word, then the next, carrying a short summary in memory. By the end of a long sentence, the early words had faded from that summary. And because each step waited for the one before, they couldn't use the thousands of cores in a GPU at once. They were slow to train, and forgetful. The transformer fixed both problems with one idea: let every word look at every other word, all at the same time."

**BEATS:**
1. 0–8 s: badge "1"; the sentence as chips: I · left · my · phone · at · the · bank · after · fishing · all · morning.
2. 8–18 s: "bank" turns red; a bracket below it splits into two illustrations: a bank building and a riverbank, with a red "?" between them.
3. 18–24 s: "fishing" turns red; a red arc jumps from "fishing" back to "bank"; the river illustration stays, the building fades.
4. 24–34 s: black background, a timeline with "2017" in big grey grotesk; serif text "Recurrent Neural Network" with R and N in red; it shortens to a black chip "RNN".
5. 34–48 s: paper; the RNN chip moves along the sentence above one word at a time; each word it passes turns grey; above it a small "summary" card with three bars that shrink as it moves.
6. 48–58 s: badge "2"; a row of numbered boxes 1–10 lighting up one at a time, with an hourglass; then a GPU chip illustration beside a grid of many red squares, most of them grey and idle.
7. 58–71 s: back to the sentence; red arcs from every word to every other word appear at once, forming a dome of arcs.

**Illustrations:** a classical bank building with a dollar sign; a riverbank with reeds and water; a GPU chip seen at an angle with a red top.

---

## 4 · Turning words into numbers (66 s)

**Header:** chapter 4 "Turning words into numbers", 16:9.

**NARRATION:**
"A computer can't read words, so the first step is to turn each token into numbers. Every model has a fixed vocabulary — in recent models, around two hundred thousand tokens — and each token gets an ID number. That ID unlocks a list of numbers called an embedding. In the original transformer, each list had 512 numbers. Think of them as coordinates on a map with 512 directions. Words with similar meanings end up close together: 'trophy' near 'medal' and 'cup', 'suitcase' near 'bag' and 'luggage'. But there's a catch. The word 'bank' gets the same starting coordinates whether it's about money or rivers. The embedding is only a first guess. The next step has to fix it using the rest of the sentence. That step is attention."

**BEATS:**
1. 0–6 s: the running example appears for the first time as chips: The · trophy · didn't · fit · in · the · suitcase · because · it · was · too · big.
2. 6–14 s: black background; a grid of hundreds of tiny grey squares with a few red ones; a counter rolls up to "≈ 200,000" in huge grotesk.
3. 14–22 s: paper; the chip "trophy" with an arrow to an ID number tag; the tag opens into a long table of small numbers.
4. 22–30 s: the table collapses into the huge number "512", then shrinks; red italic *embedding* appears.
5. 30–44 s: a 2-D axis draws itself (labelled "map of meaning" in red italic); chips drop onto it as dots: trophy, medal, cup in one cluster; suitcase, bag, luggage in another; a red circle around each cluster.
6. 44–58 s: two sentences as chips: "She put money in the bank" and "We sat on the river bank"; both "bank" chips turn red and arrows lead to the same column of three numbers (0.62 · 0.11 · −0.48), with a red "=" between them.
7. 58–66 s: red italic *attention* writes on, large.

**Illustrations:** none.

---

## 5a · Attention, step by step — part 1 (80 s)

**Header:** chapter 5 part 1 "Attention, step by step", 16:9.

**NARRATION:**
"Here's our sentence again: 'The trophy didn't fit in the suitcase because it was too big.' What does 'it' mean? You know instantly: the trophy. A suitcase being too big wouldn't stop anything fitting. The model has to work that out, and attention is how. Step one: every word creates a question, called a query. For 'it', the query is roughly: 'which thing am I talking about?' Step two: every word also creates a label, called a key, describing what it offers. 'Trophy' says: 'I'm an object, and objects can be big.' 'Suitcase' says: 'I'm a container.' 'Because' says: 'I'm just a linking word.' Step three: the model compares the query of 'it' with every key, and gives each pair a score. A good match gets a high score. Here, 'trophy' scores highest, 'suitcase' a little, and the rest almost nothing."

**BEATS:**
1. 0–10 s: the sentence chips across the top; "it" turns red with a red "?" above it.
2. 10–16 s: "trophy" pulses once; a small check mark.
3. 16–28 s: badge "1", red italic *query*; under every chip a small red square with "Q"; a red line from the "it" Q down to a red speech-bubble chip: "which thing am I talking about?"
4. 28–46 s: badge "2", red italic *key*; under every Q a small black square with "K". Thin lines lead from three keys to white speech bubbles: trophy → "I'm an object that can be big", suitcase → "I'm a container", because → "I'm a linking word".
5. 46–64 s: badge "3", red italic *scores*; lines fan out from the "it" query to every key; a grey bar grows under each word.
6. 64–80 s: the bar under "trophy" grows tall and turns red; "suitcase" medium grey; the rest stay tiny.

**Illustrations:** none.

---

## 5b · Attention, step by step — part 2 (84 s)

**Header:** chapter 5 part 2 "Attention, step by step", 16:9, continues from part 1 (same sentence and bars on screen at the start).

**NARRATION:**
"Those raw scores go through a function called softmax, which turns them into percentages that add up to a hundred. Say seventy percent for 'trophy', twenty for 'suitcase', and the last ten spread across everything else. This set of percentages is called the attention pattern. Step four: every word also carries a value — the information it actually passes along. 'It' collects a blend of those values, weighted by the percentages: mostly trophy, some suitcase, a trace of the rest. Then it adds that blend to its own numbers. On the map of meaning, 'it' moves toward 'trophy'. That's the whole trick. The query asks, the keys answer, softmax decides how much to listen, and the values carry the message. And it happens for every word at the same time, which is exactly what a GPU is good at. Change one word — 'because it was too small' — and the pattern flips. Now 'it' leans toward the suitcase."

**BEATS:**
1. 0–10 s: badge "3", red italic *softmax*; the bars snap to percentages: trophy 70% (red), suitcase 20%, others small grey "<2%". A big "= 100%" on the right.
2. 10–18 s: arcs from "it" to each word, thickness by percentage; the trophy arc thick and red; red italic *attention pattern* in the bottom right.
3. 18–34 s: badge "4", red italic *value*; under each K a small grey "V" square; coloured dots travel along the arcs into "it", most from trophy.
4. 34–46 s: the "map of meaning" axis from chapter 4 returns; "it" sits alone; a red dashed arrow moves it next to "trophy".
5. 46–58 s: four chips in a row with icons: query "asks", key "answers", softmax "how much to listen", value "the message".
6. 58–66 s: every word in the sentence fires its arcs at once, a dome of thin arcs.
7. 66–84 s: "big" is crossed out and replaced by a red chip "small"; the arcs re-weight; the thick red arc now goes from "it" to "suitcase".

**Illustrations:** none.

---

## 6 · Heads and layers (37 s)

**Header:** chapter 6 "Heads and layers", 16:9.

**NARRATION:**
"One attention pattern can only follow one kind of relationship. So a transformer runs several side by side, called heads. The original had eight. One head might link pronouns to nouns, another verbs to their objects, another neighbouring words. Then the whole block is stacked: six layers in the original model, close to a hundred in some of today's largest. Each layer refines the meaning the one before it built."

**BEATS:**
1. 0–8 s: one small card showing the sentence with the trophy arc.
2. 8–20 s: red italic *heads*; the card multiplies into a row of 8 cards; three get labels: "pronoun → noun", "verb → object", "next word", each with a different arc pattern.
3. 20–30 s: the row compresses into one block labelled "layer"; blocks stack up: 1 to 6 with a red "6", then the stack keeps growing upward to "≈ 100" in grey.
4. 30–37 s: the running sentence passes up through the stack; "it" turns more red at every layer.

**Illustrations:** none.

---

## 7 · Where the facts are stored (70 s)

**Header:** chapter 7 "Where the facts are stored", 16:9.

**NARRATION:**
"Attention moves information between words. But where does the model keep what it knows — that Paris is in France, or that water boils at a hundred degrees? Mostly in the other half of each layer: a feed-forward network. After attention, every token passes through it on its own. Picture a huge bank of switches. A phrase like 'the capital of France is' flips certain switches, and they push the token's numbers toward 'Paris'. Researchers have found that they can sometimes locate a single fact inside these layers, and even edit it. In large models, these feed-forward parts hold about two-thirds of all the parameters. So attention is the conversation between words, and the feed-forward layers are the memory they draw on. Layer after layer, the two alternate: talk, then recall, then talk again."

**BEATS:**
1. 0–10 s: two chips "Paris → France" and "water → 100°", each with a small illustration.
2. 10–20 s: one layer block opens into two halves: left "attention" (arcs icon), right red italic *feed-forward*.
3. 20–34 s: a single token chip enters the feed-forward half; a grid of hundreds of small switches; a pattern of them flips to red.
4. 34–42 s: chips "the capital of France is" go in; the red switches light; out comes a red chip "Paris".
5. 42–52 s: a magnifying glass over the switch grid finds one red cluster labelled "fact"; a pencil icon edits it.
6. 52–60 s: a big pie or bar split: feed-forward ≈ 2/3 (red), attention ≈ 1/3 (grey).
7. 60–70 s: a stack of layers, each alternating a speech-bubble icon ("talk") and a book icon ("recall"), lighting up in turn from bottom to top.

**Illustrations:** the Eiffel Tower; a kettle boiling; an old library card drawer.

---

## 8 · Why the transformer won (58 s)

**Header:** chapter 8 "Why the transformer won", 16:9.

**NARRATION:**
"So why did this design take over? Speed first. An RNN has to read word one before word two. A transformer reads all the words at once, and that's exactly what GPUs are built for. In the 2017 paper, the team trained their best translation model in three and a half days on eight GPUs, and it beat every earlier system at English-to-German. It scored 28.4 on the standard BLEU test, more than two points above the previous best. Then something more important showed up: it kept getting better as it got bigger. More data, more layers, more compute, better results, with no wall in sight. That property is what the next five years were built on."

**BEATS:**
1. 0–12 s: two timelines: "RNN" with small red dashes appearing one after another; "Transformer" with a tall stack of red bars appearing at once.
2. 12–20 s: "3.5 days" in red italic and a row of 8 small GPU icons.
3. 20–34 s: a bar chart titled "English → German (BLEU)": earlier best ≈ 26.4 grey, Transformer 28.4 red, with a medal illustration.
4. 34–50 s: an axis "size" → "quality"; a red line climbs steadily; labels "data", "layers", "compute" pop in along it.
5. 50–58 s: the line runs off the top right of the frame; "2017 → 2022" in grotesk.

**Illustrations:** a gold medal on a red ribbon.

---

## 9 · From translation to GPT (73 s)

**Header:** chapter 9 "From translation to GPT", 16:9.

**NARRATION:**
"The original transformer had two halves: an encoder that read the English sentence, and a decoder that wrote the German one. In 2018, researchers at OpenAI tried something simple. They kept only the decoder — the part that predicts the next token — and trained it on a large pile of books, with no translation at all. Just: read the text, guess the next word. They called it a Generative Pre-trained Transformer. GPT. The same year, Google kept only the encoder and built BERT, which soon helped power Google Search. GPT-2 followed in 2019, GPT-3 in 2020 with 175 billion parameters, and then ChatGPT at the end of 2022. The recipe barely changed: the same blocks, stacked higher, trained on more text. A translation machine had turned into a general-purpose writer."

**BEATS:**
1. 0–12 s: two blocks side by side: "encoder" with "Good morning" going in, "decoder" with "Guten Morgen" coming out.
2. 12–24 s: the encoder fades; the decoder is lifted out; a stack of books illustration feeds into it; the words "read → guess the next word".
3. 24–32 s: the letters G, P, T from chapter 1 come back and land on the three words: Generative · Pre-trained · Transformer.
4. 32–40 s: the encoder slides to the other side and gets the chip "BERT", with a small search-bar drawing.
5. 40–60 s: a timeline: 2018 GPT · 2019 GPT-2 · 2020 GPT-3 ("175 billion" in red) · 2022 ChatGPT; each block is taller than the last.
6. 60–73 s: the chat box from chapter 1 returns at the end of the timeline, typing a full answer.

**Illustrations:** a tall stack of old books.

---

## 10 · The price of attention (36 s)

**Header:** chapter 10 "The price of attention", 16:9.

**NARRATION:**
"There's a cost. Because every token looks at every other token, the work grows with the square of the length. Double the text, and attention does four times the work. That's why models have a context window: a limit on how much they can read at once. It's also why long documents get expensive. A lot of today's research is about getting around that square without losing what makes attention work."

**BEATS:**
1. 0–10 s: a 4×4 grid of squares (every token to every token); "×2" arrow; an 8×8 grid four times the area; the number "4×" in red.
2. 10–22 s: red italic *context window*; a long row of tiny token chips with a red frame sliding over part of it.
3. 22–36 s: an axis "tokens" → "work"; a red curve bending sharply upward.

**Illustrations:** none.

---

## 11 · Recap (18 s)

**Header:** chapter 11 "Recap", 16:9, dark background.

**NARRATION:**
"So: words become numbers. Attention lets each word gather meaning from the others. Feed-forward layers add what the model knows. Stack it high, and predict the next token."

**BEATS:**
1. Black background with four card slots numbered 1–4, all dim grey.
2. Each card fills as its line is spoken: 1 the map of meaning, 2 the attention arcs, 3 the switch grid, 4 the stack with a "next token" chip.

**Illustrations:** none.

---

## 12 · Where the title came from (38 s)

**Header:** chapter 12 "Where the title came from", 16:9, red background.

**NARRATION:**
"And the title? 'Attention Is All You Need' was a nod to the Beatles song 'All You Need Is Love', suggested by one of the authors, Llion Jones. It stuck. Since then, a long list of papers has borrowed the pattern: something, something, is all you need. Not bad for a poster. Nearly a decade later, the T in ChatGPT still stands for the same idea. And now you know what it does."

**BEATS:**
1. 0–12 s: full red background; the title "Attention Is All You Need" in large serif; a vinyl record illustration spins in from the left with a small music note.
2. 12–22 s: copies of the title pattern stack up in small serif: "… Is All You Need" ×6, slightly rotated.
3. 22–30 s: the poster from chapter 1 returns, small, with a red check mark.
4. 30–38 s: black background; "2017 → 2026" in grotesk with 2026 in red; the running sentence with the thick red arc from "it" to "trophy"; end on the "Transformer" chip.

**Illustrations:** a vinyl record with a red label; the engine from chapter 1.

---

## Fact check

| Claim | Source |
|---|---|
| Paper "Attention Is All You Need", 2017, eight authors at Google | Vaswani et al., NeurIPS 2017 |
| Base model: 512-number embeddings, 8 heads, 6 layers | the paper, §3 and Table 3 |
| 28.4 BLEU on WMT 2014 English–German; best model trained 3.5 days on 8 GPUs | the paper, Table 2 and §5.2 |
| Previous best ≈ 26.4 BLEU (ensembles) | the paper, Table 2 |
| Feed-forward layers ≈ two-thirds of the parameters | standard 4× hidden size; per layer 8d² vs 4d² for attention |
| GPT 2018 (decoder only, BooksCorpus); BERT 2018 (encoder only) | OpenAI 2018; Devlin et al. 2018 |
| GPT-3: 175 billion parameters, 2020; ChatGPT: November 2022 | Brown et al. 2020; OpenAI |
| Title nod to "All You Need Is Love", from Llion Jones | interviews with the authors |
| Recent vocabularies ≈ 200,000 tokens | e.g. OpenAI's o200k tokenizer |
| "Close to a hundred layers" | GPT-3 has 96 |
