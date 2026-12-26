// Static editorial material plus aggregate signals from public, indexed roles.
const root = '/interview-guides'
type Guide = {
  slug: string
  role: string
  focus: string
  workflow: string
  titles: string[]
  headline: string
  context: string
  questions: [string,string,string][]
  example: string
  check: string
}
const guides: Guide[] = [
  {
    slug: 'forward-deployed-engineer',
    role: 'Forward Deployed Engineer',
    focus: 'Reliability',
    workflow: 'Prevent a duplicate CRM update when a webhook retries after losing its receipt.',
    titles: ['forward deployed engineer','forward deployed software engineer','forward deployed ai engineer'],
    headline: 'Can a retry create a second sales lead?',
    context: 'A CRM connector times out after submitting event E10 for account W. The assistant proposes sending it again. A local log says “attempted.” The CRM receipt is missing. A second write might send the prospect another welcome message.',
    questions: [
      ['What do you know about the first write?', 'The client saw a timeout. What evidence would change your next action?', 'Separates a transport failure from a rejected write. Checks a durable receipt for this account and event.'],
      ['How would you demonstrate recovery?', 'Two workers receive E10 at once. Where does the decision happen?', 'Places a single claim on the account and event before any side effect. Describes a safe review path when status is unknown.'],
      ['How could the customer stop the connector?', 'What should happen to pending events during the pause?', 'Keeps pending events available, names a reconciliation owner and tests recovery with a new event and a repeated one.'],
    ],
    example: 'I would hold E10, look up the client’s receipt and compare the account and event ID. If the first update was confirmed, I would suppress the retry. If the receipt service was down, I would preserve the request for review. I would test a fresh event separately to show we can still accept new work.',
    check: 'Ask the interviewer to replay the same event twice on paper. They should be able to point to the record that prevents the second write.',
  },
  {
    slug: 'solutions-engineer',
    role: 'Solutions Engineer',
    focus: 'Client communication',
    workflow: 'Demonstrate when a support assistant should escalate a refund request with no written policy.',
    titles: ['solutions engineer','solution engineer','sales engineer'],
    headline: 'How do you demo a limit to a buyer?',
    context: 'A support director asks for an AI refund demo. The only fact available is that an order shipped. The buyer expects a promise of faster resolution. Assume ten calls take five staff minutes each today.',
    questions: [
      ['What would you ask before the demo?', 'What counts as a resolved call if the customer has to call back?', 'Defines a completed outcome, the eligible call types and the current review time.'],
      ['Show two requests from the same shopper.', 'What can staff say when the policy is missing?', 'Demonstrates a supported shipment answer and a refund handoff with an owner. Keeps eligibility open.'],
      ['Would the pilot save staff time?', 'With help, a routine call takes three minutes and a dispute takes seven. Try two and then six disputes in ten calls.', 'Computes 38 and 54 minutes against a 50-minute baseline. States which figures are assumptions.'],
    ],
    example: 'The demo can confirm shipment. For a refund I would show the policy gap and ask the support lead to take over. Five disputes in ten calls would erase the modeled time benefit. I would measure real case mix and repeat contacts before discussing savings.',
    check: 'Look for a buyer who could repeat both paths, state the break-even assumption and explain who will own the pilot.',
  },
  {
    slug: 'ai-product-manager',
    role: 'AI Product Manager',
    focus: 'Rollout judgment',
    workflow: 'Decide whether to pilot support ticket routing when mixed requests hide outages.',
    titles: ['product manager','product management'],
    headline: 'Would you ship a router that gets 15 of 16 right?',
    context: 'A service desk tests twelve straightforward support tickets and four ambiguous ones. Its pilot requires at least eleven correct direct routes and all four ambiguous tickets sent to staff. The assistant gets every direct route right but misses one handoff.',
    questions: [
      ['Would you approve the pilot?', 'Which number in the summary hides the risk?', 'Checks the two release conditions separately. Identifies the failed handoff and asks about its severity.'],
      ['What should the team test next?', 'The missed ticket mentions both billing and an outage. Who needs to see it?', 'Proposes a mixed-intent test and an explicit incident owner. Includes a billing-only control.'],
      ['How would you narrow the rollout?', 'When would you switch back to manual routing?', 'Defines an observable stop condition, limits exposure and identifies who can disable the feature.'],
    ],
    example: 'I would pause. The clear tickets passed at 12 of 12, but the handoff result was 3 of 4. I would first run shadow routing on mixed cases and compare against staff decisions. A missed outage would stop the exercise until the service desk lead reviewed it.',
    check: 'Ask for the same decision with eleven clear successes and four correct handoffs. The total stays at fifteen while the release decision changes.',
  },
  {
    slug: 'ai-operations',
    role: 'AI Operations Lead',
    focus: 'Evaluation quality',
    workflow: 'Audit an AI knowledge base assistant for unsupported citations and manage the manual review queue.',
    titles: ['operations lead','operations manager','quality operations','data operations'],
    headline: 'Which AI drafts get a human check first?',
    context: 'A documentation assistant produces twenty replies. Four concern retention promises. Sixteen describe routine export settings. Staff can inspect eight replies before the next shift. The manual describes export formats but says nothing about retention.',
    questions: [
      ['How would you allocate eight reviews?', 'How will you select routine drafts without picking only easy ones?', 'Prioritizes unsupported commitments and explains a repeatable sampling method for the rest.'],
      ['What would you record for a faulty citation?', 'The correct article exists but covers only file formats. Is the claim supported?', 'Checks the actual claim against the passage. Records the mismatch, an owner and the required retest.'],
      ['What can the next shift safely conclude?', 'If one of four routine checks failed, how many unchecked replies are wrong?', 'Keeps observed defects separate from unknown cases. Identifies a release hold and a next action.'],
    ],
    example: 'I would hold all four retention claims and sample four routine replies across the batch. If one sample fails, the evidence is one defect in four inspected routine cases. Twelve routine cases remain unchecked. I would flag related replies and ask the documentation owner to approve a corrected example before release.',
    check: 'Have the next reviewer account for all twenty drafts, including unresolved ones, without seeing customer records.',
  },
  {
    slug: 'ai-evaluation-analyst',
    role: 'AI Evaluation Analyst',
    focus: 'Evaluation quality',
    workflow: 'Evaluate answers to invoice questions when review coverage differs across vendors.',
    titles: ['evaluation analyst','evaluation engineer','model evaluation','ai evaluator','evals engineer'],
    headline: 'Can the team trust a 98% pass rate?',
    context: 'Two batches contain 50 invoice questions each. A reviewer checks every answer in the first batch and 10 flagged answers in the second. The checks find one mistake in each batch. A dashboard divides two errors by all 100 questions.',
    questions: [
      ['What would you put on the dashboard?', 'Which answers have no independent check?', 'Uses 58 correct out of 60 reviewed and identifies 40 unanswered checks.'],
      ['How would you compare vendors?', 'Flagged questions may be harder. What does that change?', 'Separates the sampling rules and proposes a comparable check for both batches.'],
      ['What should be fixed first?', 'One error is punctuation. The other changes a due date.', 'Distinguishes severity, contains the consequential error and names a follow-up test.'],
    ],
    example: 'I would report one error out of 50 in the complete batch and one out of 10 among flagged answers. I cannot estimate the second batch from those flagged cases alone. I would audit a random selection of the remaining 40 and keep the due date field under human review.',
    check: 'Ask the analyst to label each denominator and describe one result that would change their recommendation.',
  },
  {
    slug: 'ai-implementation-specialist',
    role: 'AI Implementation Specialist',
    focus: 'Integration design',
    workflow: 'Resolve a calendar conflict after two rooms were displayed as available to a customer.',
    titles: ['implementation specialist','implementation engineer','implementation consultant','implementation manager'],
    headline: 'Two rooms appear available. Can you confirm either?',
    context: 'A training coordinator asks for a quiet room for eight people on Friday. The calendar shows two rooms free. One seats six. The other has no capacity listed. The integration last refreshed yesterday.',
    questions: [
      ['What can you tell the coordinator now?', 'The coordinator needs a response in five minutes.', 'Distinguishes a status update from confirmation and gives a specific next check.'],
      ['Which records would you request?', 'The room directory and calendar disagree.', 'Names an owner for capacity, checks current availability and avoids collecting attendee details.'],
      ['How would you test a fix?', 'A room is booked between lookup and confirmation.', 'Tests a conflicting reservation and expects a clear fallback without double booking.'],
    ],
    example: 'I would rule out the six-seat room. I would tell the coordinator the second room is unconfirmed and give a time for my next update. I would verify its capacity with facilities and check the live calendar before asking the authorized organizer to reserve it.',
    check: 'Ask for one message the coordinator could act on and a separate technical note that avoids attendee data.',
  },
]
export const guidePaths: string[] = [root, ...guides.map(g=>root+'/'+g.slug)]

function esc(s:string) {
  return s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
}
function offer(g:Guide) {
  const params = new URLSearchParams({ via:'guide', track:g.slug })
  return '<a class="btn" href="/kit?'+esc(params.toString())+'">Preview the free 45-minute plan</a>'
}

type Signal = { n:number; employers:number; refreshed:string; id:string; title:string; company:string }
async function signals(db:D1Database, list:Guide[]) {
  const queries=list.map(g=>db.prepare(`WITH matches AS (
    SELECT id,title,company,updated_at,posted_at FROM published_jobs WHERE source!='direct'
    AND EXISTS(SELECT 1 FROM json_each(?) t WHERE instr(replace(lower(title),'-',' '),t.value)>0)
  ) SELECT (SELECT count(*) FROM matches) n, (SELECT count(distinct company) FROM matches) employers,
  (SELECT max(updated_at) FROM matches) refreshed, id,title,company
  FROM matches ORDER BY posted_at DESC,id LIMIT 1`).bind(JSON.stringify(g.titles)))
  try {
    const rows=await db.batch<Signal>(queries)
    return rows.map(({results},i)=>{
      const r=results[0]
      if (!r) return '<p>No matching titles in the current index.</p>'
      return `<p><strong>${Number(r.n)} listings · ${Number(r.employers)} employers</strong> · Last check ${esc(r.refreshed.slice(0,10))} UTC</p>
      <p><a href="/jobs/${encodeURIComponent(r.id)}">${esc(r.title)} · ${esc(r.company)} →</a></p>
      <small>Title matches include “${list[i].titles[0]}” and related titles.</small>`
    })
  } catch {
    return list.map(()=>'<p>Listing counts are temporarily unavailable.</p>')
  }
}

export async function guidePage(path:string,db:D1Database):Promise<Response> {
  const g=guides.find(x=>path===root+'/'+x.slug)
  if (!g && path!==root) return new Response('Guide not found',{status:404})
  const stats=await signals(db,g?[g]:guides)
  const title=g?g.role+' interview questions and sample answer':'AI interview guides for hiring teams'
  const desc=g?g.workflow+' Three structured interview questions with follow-ups, evidence and a worked example.':'Choose a role and run a short, structured interview with synthetic examples, follow-up questions and observable evidence.'
  const content=g?`
    <a href="${root}">← All interview guides</a>
    <div class="gb-intro"><span>${g.focus} · 15-minute interview</span>
    <h1>${g.role} interview questions</h1><p>${g.headline}</p></div>
    <p><a href="#panel">Jump to the three questions ↓</a></p><section class="gb-case"><h2>The scenario</h2><p>${g.context}</p><small>Fictional exercise. No real client data or implementation required.</small></section>
    <section id="panel"><h2>Three questions for the panel</h2>
    <p>Read the scenario aloud or offer it in writing. Allow four minutes per question and three for the close. Use the same prompts across the round.</p>
    ${g.questions.map(([q,follow,evidence],i)=>`<article><h3>${i+1}. ${q}</h3><p><strong>Follow-up</strong> · ${follow}</p><p><strong>Listen for</strong> · ${evidence}</p></article>`).join('')}</section>
    <section><h2>One possible answer</h2><blockquote>${g.example}</blockquote><p>${g.check}</p></section>
    <section><h2>Close with evidence</h2><p>Record one decision, the evidence the participant used and one unanswered question. Compare notes independently before discussing. Accept other solutions that address the same risks.</p></section>
    <section class="gb-case"><h2>Related roles on JobX</h2>${stats[0]}<p>We count published links from indexed employer feeds. Multiple locations can share an opening. The examples above are independent of the employers listed.</p></section>
    <section><h2>Run a 45-minute interview</h2><p>Get a free panel agenda without an email. The $499 kit adds a candidate handout, 12 replayable cases and a private guide for human review.</p>${offer(g)}</section>`
    :`
    <div class="gb-intro"><span>For hiring teams · Free guides</span><h1>AI interview guides</h1><p>${desc}</p></div>
    <div class="gb-grid">${guides.map((x,i)=>`<article><h2><a href="${root}/${x.slug}">${x.role} →</a></h2>
      <h3>${x.headline}</h3><p>${x.workflow}</p><div class="gb-stat">${stats[i]}</div>
      <a href="${root}/${x.slug}">Read the free guide →</a>${offer(x)}</article>`).join('')}</div>
    <section><h2>How to use these guides</h2><p>Start with a free 15-minute discussion. If you need a repeatable work sample, each $499 kit includes a 45-minute handout, 12 cases with an offline replay and a private reviewer guide.</p>
    <p>Listing counts reflect indexed employer links with related titles. A role can appear in multiple locations. Scenarios are fictional and independent of the employers shown.</p></section>`
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title} · JobX</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="https://jobx.us${path}">
    <link rel="icon" href="/jobx.svg"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/guide.css"></head>
    <body><header><div class="gb-bar"><a class="brand" href="/"><img src="/jobx.svg" width="34" height="34" alt="">JobX</a><a href="/hire">For employers</a><a href="/post">Post a job</a></div></header>
    <main class="gb${g?' gb-detail':''}">${content}</main>
    <div class="gb-bar"><a href="${root}">All guides</a><a href="/">Find AI jobs</a><a href="/privacy">Privacy</a></div></body></html>`,
    {headers:{'content-type':'text/html; charset=utf-8','cache-control':'public, max-age=180'}})
}
