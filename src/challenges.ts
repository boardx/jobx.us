export interface Challenge {
  category: string
  title: string
  scenario: string
  deliverable: string
  days: string[]
  rubric: string[]
  source: { label: string; url: string }
}

// These are JobX practice briefs. The employer links document the kinds of work in each role.
export const challenges: Challenge[] = [
  {
    category: 'Engineering',
    title: 'Deliver a client’s AI help desk',
    scenario:
      'A client wants AI to draft answers from its software manual. Support staff need to check the source and keep working through outages.',
    deliverable: 'A local prototype, a 12-case test report and a handoff guide for the client’s engineer.',
    days: [
      'Invent three help articles on setup, exports and billing. Assign each a stable ID.',
      'Write eight questions with expected source IDs and four the manual cannot answer.',
      'Build keyword search. Log the top result and time for each of the 12 questions.',
      'Use a model or labeled mock to draft a reply with its source ID, or hand the case to staff.',
      'Simulate a timeout and a bad citation. Route both to staff without sending a reply.',
      'Compare search and draft results against your key. Record errors and time per case.',
      'Package a one-command replay, an example failure and steps to switch back to search.',
    ],
    rubric: [
      'The demo runs on fictional data without client credentials. Mock results are labeled.',
      'The report separates correct citations out of eight from safe handoffs out of four.',
      'A maintainer can reproduce both faults and disable drafting without losing search.',
    ],
    source: {
      label: 'Anthropic · Forward Deployed Engineer',
      url: 'https://job-boards.greenhouse.io/anthropic/jobs/5391016008',
    },
  },
  {
    category: 'Business',
    title: 'Pitch a technical pilot',
    scenario:
      'A support director wants a voice assistant to shorten calls. As the presales engineer, show what a small pilot could prove and where people stay involved.',
    deliverable: 'A three-minute demo script, a time estimate and a setup sheet for the buyer.',
    days: [
      'List three discovery questions about call volume, repeat work and when staff must step in.',
      'Write fictional call transcripts for eight routine requests and two disputes. Use text only.',
      'Draw how a request moves from the assistant to an order lookup and a human reviewer.',
      'Script a routine lookup and a disputed order. Show the handoff and the data it carries.',
      'Assume five staff minutes per call. With AI count three per routine call and seven per dispute.',
      'Compare two, five and six disputes per ten calls. Find where the time benefit disappears.',
      'Rehearse the demo. Give the buyer setup steps, a pilot owner and one reason to stop.',
    ],
    rubric: [
      'The demo shows both outcomes with invented orders and no recordings.',
      'The sheet labels assumptions and shows staff time for all three call mixes.',
      'The buyer can repeat a lookup and identify who decides whether to continue.',
    ],
    source: {
      label: 'ElevenLabs · Enterprise Solutions Engineer',
      url: 'https://elevenlabs.io/careers/4738893a-de4f-4a06-b104-315c6a4d366c/enterprise-solutions-engineer-sweden',
    },
  },
  {
    category: 'Product',
    title: 'Decide whether to launch AI routing',
    scenario:
      'A service desk wants to route tickets faster. A confident guess on an ambiguous request can send a customer to the wrong team.',
    deliverable: 'A one-page pilot decision with a test set, results table and rollback rule.',
    days: [
      'Define three destinations for setup, billing and outages. Reserve a fourth for human review.',
      'Invent four tickets per destination. Save expected routes separately from ticket text.',
      'Set a pilot rule first. Require at least 11 of 12 clear routes and all four uncertain handoffs.',
      'Route the tickets by keyword first. Record ties and misses as requests for review.',
      'Run a model on the same text or use labeled simulated outputs. Keep the answer key hidden.',
      'Compare results by destination. Stress-test a 15/16 score that missed one handoff.',
      'Recommend a pilot or a pause. Name the owner and the failure that would restore manual routing.',
    ],
    rubric: [
      'Both methods use the same 16 fictional tickets and the same answer key.',
      'The decision checks clear and ambiguous cases separately against the original rule.',
      'The memo explains a failure and limits simulated findings to a rehearsal.',
    ],
    source: {
      label: 'Scale AI · Product Manager, AI Applications',
      url: 'https://job-boards.greenhouse.io/scaleai/jobs/4751108005',
    },
  },
  {
    category: 'Operations',
    title: 'Audit an AI support queue',
    scenario:
      'A team can check eight of 20 AI drafts before a training exercise. Incorrect refund promises require immediate review.',
    deliverable: 'A review sheet, an escalation checklist and a decision on whether to release the batch.',
    days: [
      'Write a fictional policy allowing staff to review refunds but forbidding automatic promises.',
      'Invent four refund drafts with one false promise and 16 routine replies with one wrong link.',
      'Define critical and minor defects. Decide which defects block release before scoring.',
      'Check all refund drafts plus routine replies 4, 8, 12 and 16. Save the rest for later review.',
      'Log defects by group. Flag unchecked items and explain which errors the sample could miss.',
      'Rewrite the faulty instruction, correct a draft and run that case through the checklist again.',
      'Recommend release or hold. Assign an owner, a deadline and a condition for resuming work.',
    ],
    rubric: [
      'The sheet accounts for all 20 fictional drafts within the eight-review budget.',
      'The report distinguishes checked cases from unchecked ones and explains sampling risk.',
      'A reviewer can trace a critical error through correction, retest and release approval.',
    ],
    source: {
      label: 'Scale AI · Data Quality & Operations Lead',
      url: 'https://job-boards.greenhouse.io/scaleai/jobs/4750929005',
    },
  },
  {
    category: 'Data',
    title: 'Explain a drop in AI adoption',
    scenario:
      'Two client teams say adoption rose. The combined dashboard shows a decline. Check whether the numbers can both be right.',
    deliverable: 'A spreadsheet or SQL query, a two-week chart and a short note to the rollout lead.',
    days: [
      'Define adoption as weekly active seats divided by eligible seats. Use fictional team totals.',
      'Enter week one counts. Team A used 18 of 20 seats and team B used 12 of 30.',
      'Add week two. Team A used 19 of 20 and team B used 27 of 60. Check for duplicate team-weeks.',
      'Calculate both team rates and the pooled rate from totals. Compare with an unweighted average.',
      'Reweight week two using week one’s seat mix of 40% A and 60% B. Chart both results.',
      'Test a zero-seat row. Flag the undefined rate and explain how your totals handle it.',
      'Explain the change in three sentences. Identify one question the counts cannot answer.',
    ],
    rubric: [
      'Formulas reproduce all four team rates and both overall rates from the counts.',
      'The chart distinguishes changes in team size from changes in adoption within teams.',
      'The note uses aggregate data and avoids attributing motives to individual employees.',
    ],
    source: {
      label: 'OpenAI · Data Scientist, Analytics Enablement',
      url: 'https://openai.com/careers/data-scientist-analytics-enablement-san-francisco/',
    },
  },
  {
    category: 'Design',
    title: 'Make an AI automation reversible',
    scenario:
      'A team wants a daily AI summary of project changes. A sensitive draft could reach the wrong channel if approval is hard to find.',
    deliverable: 'A clickable or text prototype with an annotated walkthrough of a failed run and recovery.',
    days: [
      'Invent a project, three changes and two channels. Define who can approve a summary.',
      'Sketch setup with schedule, time zone, destination and a preview of the next run.',
      'Show a dry run using fictional changes. Mark exactly what the assistant can read and send.',
      'Put a wrong channel in the preview. Add edit, approve and cancel actions before delivery.',
      'Show how a failed run appears in history and how to retry without a duplicate post.',
      'Check keyboard order and visible focus, or annotate both on the text version.',
      'Walk through the error, correction and retry. Record one design revision and its rationale.',
    ],
    rubric: [
      'The reviewer can see the destination and cancel before anything leaves the prototype.',
      'The failure state explains what happened and whether a retry would send anything twice.',
      'The design gives every action a keyboard path. It distinguishes annotations from tests.',
    ],
    source: {
      label: 'GitLab · Staff Product Designer, AI Automations and Events',
      url: 'https://job-boards.greenhouse.io/gitlab/jobs/8995512002',
    },
  },
  {
    category: 'Research',
    title: 'Find a hidden model regression',
    scenario:
      'A new assistant matches the old accuracy score. The release team wants to know which answers improved and which got worse.',
    deliverable:
      'A reproducible evaluation sheet or notebook with a case comparison and a release recommendation.',
    days: [
      'Invent a delivery policy. Write six direct questions and six exceptions with a fixed answer key.',
      'Define what counts as correct and which mistakes should block a release.',
      'Simulate baseline errors on direct questions 1 and 2. Keep raw answers and case IDs.',
      'Simulate an update that fixes both mistakes and misses the first two exceptions instead.',
      'Compare accuracy and count corrections, regressions and unchanged results by case ID.',
      'Inspect a regression. Write a new question that would catch the same failure in future.',
      'Share the scoring rules, simulated outputs and decision. State what still needs a real model test.',
    ],
    rubric: [
      'Both simulated runs use identical inputs, IDs and scoring rules.',
      'The report identifies each changed case even if total scores match.',
      'The decision refers to error severity and keeps simulated results separate from model claims.',
    ],
    source: {
      label: 'Anthropic · Research Engineer, Post-Training Model Evaluations',
      url: 'https://job-boards.greenhouse.io/anthropic/jobs/5198255008',
    },
  },
  {
    category: 'Marketing',
    title: 'Launch a mock AI integration',
    scenario:
      'A fictional notes app turns meeting decisions into draft tasks. A partner wants to advertise automatic delivery, which the integration cannot do.',
    deliverable: 'A launch page draft, a partner brief and a table tracing claims to evidence.',
    days: [
      'Invent two apps. Document how they import notes, draft tasks and ask for approval.',
      'Choose a buyer and a specific meeting problem. Write a headline and a short product explanation.',
      'Show the workflow with invented notes, a sample task and the approval step.',
      'List every claim beside the fact or demo step that supports it. Remove unsupported time savings.',
      'Draft a partner announcement and flag the automatic delivery claim for correction.',
      'Name approvers for copy, visuals and data use. Leave real sign-offs blank.',
      'Package both drafts. Plan to track the share of trials approving a first task within seven days.',
    ],
    rubric: [
      'Every product claim links to evidence and both drafts explain manual approval.',
      'The materials use fictional brands and contain no endorsements or real customer notes.',
      'The launch plan names an approver and defines activation with a time window and denominator.',
    ],
    source: {
      label: 'Anthropic · Product Marketing Manager, Integrations and Partners',
      url: 'https://job-boards.greenhouse.io/anthropic/jobs/5502425008',
    },
  },
]
