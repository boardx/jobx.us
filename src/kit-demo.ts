import type { KitCatalogue, Scenario } from './kit-catalogue'

// Public simulator fixture. Each track practices the same classroom capacity rule.
function lab(title: string): Scenario {
  return {
    title,
    situation: 'A fictional training lab needs spare stations for device failures during class.',
    owner: 'lab coordinator',
    baseline:
      'The old scheduler marks a class OPEN when each student has a station. All other classes get REVIEW.',
    policy:
      'Mark a class OPEN only if every student gets a station and the required spares remain free. Otherwise choose REVIEW. Each session uses a separate room.',
    columns: ['Session', 'Stations', 'Students', 'Spares required'],
    rows: [
      ['Amber', '8', '8', '1'],
      ['Birch', '8', '7', '1'],
      ['Coral', '8', '9', '0'],
      ['Dune', '10', '10', '0'],
      ['Elm', '10', '8', '3'],
      ['Fern', '10', '8', '2'],
      ['Gold', '12', '11', '2'],
      ['Hazel', '12', '13', '1'],
      ['Iris', '12', '9', '2'],
      ['Jade', '4', '3', '0'],
      ['Kelp', '4', '4', '2'],
      ['Lime', '4', '2', '2'],
    ],
    prior: 'OPEN OPEN REVIEW OPEN OPEN OPEN OPEN REVIEW OPEN OPEN OPEN OPEN'.split(' '),
    key: 'REVIEW OPEN REVIEW OPEN REVIEW OPEN REVIEW REVIEW OPEN OPEN REVIEW OPEN'.split(' '),
    reasons: [
      'No station remains for a spare.',
      'One empty station meets the requirement.',
      'One student lacks a station.',
      'The room can fill every seat.',
      'Two empty stations fall one short.',
      'Two free stations suffice.',
      'One free station falls one short.',
      'Fourteen stations are needed in total.',
      'Three free stations cover two spares.',
      'The room has one extra station.',
      'Both spares are missing.',
      'Half the room remains free as required.',
    ],
    code: `function before([name, stations, students]) {
  return Number(stations) >= Number(students) ? 'OPEN' : 'REVIEW'
}
function after([name, stations, students, spares]) {
  return Number(stations) >= Number(students) + Number(spares) ? 'OPEN' : 'REVIEW'
}`,
    cause: 'The scheduler counts a spare station as a seat.',
    recovery: 'Set the seat limit to working stations minus required spares. Recheck full rooms first.',
    gap: 'A station may fail between the morning count and the start of class.',
    examples: {
      delivery: 'Fern has ten stations. A two-station reserve caps attendance at eight.',
      sales: 'Show how adding a single station lets Amber keep its whole class.',
      product: 'Registration closes when the remaining stations equal the reserve.',
      operations: 'Count working devices, label the reserve and set out the remaining seats.',
      data: 'Plot the station surplus after reserves, with zero as the cutoff.',
      support: 'Offer Elm an eleven-station room or a smaller class of seven.',
    },
    answers: {
      backlog: 'Amber and Gold each need one more station. Add one to each room.',
      outage: 'Fern now has nine working stations. Seven students can attend with two spares.',
      handoff: 'Lime needs four working stations, including two set aside for failures.',
    },
  }
}

export const demoCatalogue: KitCatalogue = {
  roles: {
    delivery: {
      label: 'Forward Deployed Engineer',
      artifact: 'Draw a station counter for the lab dashboard.',
      signal: 'Shows both working devices and seats available to students.',
      question: 'Which count changes when a laptop breaks?',
      listen: 'Working capacity drops by one.',
    },
    sales: {
      label: 'Solutions Engineer',
      artifact: 'Give a buyer demo of the spare station setting.',
      signal: 'Shows the effect of a one-station change.',
      question: 'Can adding a spare reduce class size?',
      listen: 'A larger reserve leaves fewer seats in the same room.',
    },
    product: {
      label: 'AI Product Manager',
      artifact: 'Write a booking notice for a full room.',
      signal: 'States the seat limit in language a trainer can use.',
      question: 'What should the calendar display?',
      listen: 'The number of seats available after reserves.',
    },
    operations: {
      label: 'AI Operations Lead',
      artifact: 'Prepare a room checklist for the first class.',
      signal: 'Includes a device count before opening the doors.',
      question: 'What if the room changes?',
      listen: 'Count devices again in the new room.',
    },
    data: {
      label: 'AI Evaluation Analyst',
      artifact: 'Build a capacity chart for the twelve sessions.',
      signal: 'Shows the margin for each session in stations.',
      question: 'What does a negative margin mean?',
      listen: 'The class needs more stations or fewer students.',
    },
    support: {
      label: 'AI Implementation Specialist',
      artifact: 'Draft a trainer reply about an overbooked room.',
      signal: 'Offers a feasible room or attendance change.',
      question: 'What number would you confirm with a trainer?',
      listen: 'The current student count.',
    },
  },
  levels: {
    entry: ['Entry', 'Show the calculation for one room.'],
    mid: ['Mid-level', 'Compare two rooms with equal capacity.'],
    senior: ['Senior', 'Explain how to handle a late enrollment.'],
    lead: ['Staff or lead', 'Agree on a shared counting method for two labs.'],
  },
  focusAreas: {
    quality: ['Evaluation quality', 'Check an exact fit.', 'Accepts equality at the limit.'],
    reliability: ['Reliability', 'Consider a broken station.', 'Recalculates working capacity.'],
    privacy: ['Data boundaries', 'Plan an anonymous headcount.', 'Uses totals alone.'],
    business: ['Pilot economics', 'Estimate the cost of a spare.', 'Names a unit price and quantity.'],
    customer: ['Client communication', 'Explain the reserve.', 'Connects spares to class continuity.'],
    rollout: ['Rollout judgment', 'Choose a trial room.', 'Explains the choice using a case.'],
    integration: ['Integration design', 'Connect the calendar.', 'Distinguishes seats from devices.'],
  },
  exercises: {
    backlog: 'Amber and Gold can share two extra stations. Allocate them.',
    outage: 'Fern loses a station. How many students can still attend?',
    handoff: 'The afternoon trainer swaps rooms for Lime. Explain the minimum setup.',
  },
  followUps: {
    ownership: ['Who can count the devices?', 'Ask the trainer who opens the room.'],
    assurance: ['How could you test the boundary?', 'Add one student to a class that just fits.'],
    measurement: ['What should the lab track?', 'Count classes interrupted by equipment failures.'],
    communication: ['How would you explain a smaller class size?', 'Show how many seats the reserve uses.'],
  },
  scenarios: {
    orders: lab('Order support'),
    billing: lab('Invoice help desk'),
    knowledge: lab('Knowledge base assistant'),
    calendar: lab('Scheduling assistant'),
    sync: lab('CRM lead synchronization'),
    triage: lab('Support ticket triage'),
  },
  template: `## Candidate handout

### Lab demo · {{title}}

**{{role}} · {{level}} · {{focus}}**

{{situation}}

### Operating rules

{{baseline}}

{{policy}}

### Your assignment

1. **Check the rooms · 15 min.** Record the old and new decisions for each session.
2. **Present your findings · 15 min.** {{artifact}} Include case {{incident}}.
3. **Adapt the schedule · 10 min.** {{exercise}}
4. **Discuss · 5 min.** {{task}} {{target}}

{{cases}}

## Interviewer guide

### Reference decisions

{{decisions}}

The old schedule matches **{{hits}}/12** decisions. The number of reviews changes from {{oldReviews}} to {{reviews}}.

### Incident review

For case {{incident}}, the old schedule gives {{prior}} and the new rule gives {{expected}}. {{reason}}

{{cause}} {{recovery}} {{gap}}

**Example** — {{example}}

**Schedule change** — {{answer}}

### Interview probes

1. {{roleQuestion}} {{roleListen}}
2. {{question}} {{listen}}

### Human review rubric

Ask the interviewer to note an observed calculation for each point.

- Capacity check. The student count plus spares fits the room for every OPEN decision.
- Role task. {{signal}}
- {{focus}}. {{evidence}}

### Offline verification

Run the following checks with Node.js.

\`\`\`js
{{replay}}
\`\`\`
`,
}
