# QuoteDesk — Founder Video Script (5 minutes)

Record in English, in your own words. This is a guide, not a teleprompter —
sound like yourself. Screen-record the demo part; face camera for the rest.
Total target: about 5 minutes. Keep it moving, no long pauses.

---

## 1. Intro — who I am (0:00–0:45)

> Hi, I'm Pranjal Kumar. I'm a final-year BTech Computer Science student at
> Bennett University, graduating in 2027.
>
> Over the last few months I've been building and shipping real products, not
> just college projects — live websites that people actually use. I like
> building fast, putting things in front of users, and improving from
> feedback.
>
> For this assignment, I built **QuoteDesk** — a business app with an MCP
> server. Let me show you what it does, and then why I think it can win.

## 2. Best work so far (0:45–1:15)

> My best work so far is **PlacementPrep India** — a free voice mock-interview
> platform for campus placements. Students pick a company or a role, answer
> questions out loud, and get scored on accuracy, depth and clarity. It has
> 31 company modes, 12 role modes, over two thousand questions, and it's live
> at placementprepind.online.
>
> I've also built **Medical Report Intelligence**, which explains lab reports
> in simple language, and a restaurant QR ordering system. Everything is on
> my GitHub, and I push as I build.
>
> The common thread: I ship complete products — frontend, backend, deployment
> — and I care about how they feel to use.

## 3. Why this can win (1:15–2:15)

> Now, the problem QuoteDesk solves. Freelancers and small agencies lose
> deals because quotes are slow and ugly. Someone asks for a price, and two
> days later they get a messy Word document or a WhatsApp message with a
> number in it. No structure, no terms, no follow-up.
>
> But these same freelancers already live inside Claude. They use it to write
> proposals, emails, everything. So I asked: what if Claude could create the
> actual business document — not just text, but a real quote stored in a real
> app?
>
> That's QuoteDesk. You describe the job to Claude in plain language. Claude
> works out the line items, the pricing and the terms, and calls my MCP
> server to create the quote. You get a clean, shareable client link. You can
> edit anything in the app — prices, tax, terms — and track whether it's
> draft, sent, accepted or declined.
>
> One important design choice: **there is no AI inside my app, and no API key
> is needed.** Claude is the intelligence. QuoteDesk is the system of record.
> That makes it cheap to run, reliable, and it works with the Claude
> subscription the user already pays for.

## 4. Demo (2:15–4:15) — screen record

[Show Claude with QuoteDesk connected. Type/say the prompt live.]

> Let me show you. I've connected QuoteDesk to Claude as an MCP server.
> I'll just ask:
>
> "Create a quote for Bloom Cafe — logo suite twenty-eight thousand rupees,
> menu design twenty-two thousand, eighteen percent GST, forty percent
> advance, valid fourteen days."
>
> [Claude calls `create_quote`, returns the link.]
>
> Claude called the `create_quote` tool and gave me a shareable link. Let me
> open it.
>
> [Open the app. Show the quote in the list, then the editor.]
>
> Here's the quote inside QuoteDesk — line items, GST, total, terms, all
> filled in by Claude. And I'm in control: if the client negotiates, I change
> the price here, add a discount, update the terms, and save.
>
> [Change a price or add a discount. Save.]
>
> Now the client view — this is what the client sees. Clean, professional,
> print-ready. I copy the link and send it on WhatsApp or email.
>
> [Switch to Client view. Copy link.]
>
> And when the client says yes, I mark it accepted — or I can just tell
> Claude, "mark the Bloom Cafe quote accepted," and it updates through MCP.
>
> [Show status change, or the list with accepted/pipeline totals.]
>
> There's also a full REST API and a local MCP server for Claude Desktop, so
> it works both ways — remote connector or local install. The whole thing has
> zero dependencies and automated tests covering the API and both MCP
> transports.

## 5. How it makes money (4:15–5:00)

> How does this make money? Freemium. A few quotes a month free, then a paid
> plan — say three to five hundred rupees a month — for unlimited quotes,
> custom branding, automatic follow-up reminders, and quote analytics: who
> opened it, when, how many times.
>
> And the bigger play: an accepted quote is one click away from an invoice,
> and an invoice is one click away from a payment. That's exactly where a
> company like Volopay comes in — QuoteDesk brings the intent, Volopay moves
> the money. For agencies doing international work, getting paid across
> borders is the painful part, and that's the problem Volopay already solves.
>
> So: Claude writes the quote, you own it, the client gets a clean link — and
> when they accept, the money should flow just as easily.
>
> I'm Pranjal. This is QuoteDesk. Thank you.

---

### Recording checklist

- [ ] App open in browser, seeded quotes visible, Claude connected (test the prompt once before recording)
- [ ] Demo quote prompt ready to paste
- [ ] Quiet room, phone on silent, camera at eye level
- [ ] One clean take if possible; small mistakes are fine, energy matters more
- [ ] End screen / description: app link + GitHub repo link
