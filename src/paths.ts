export interface CareerPath {
  title: string
  category: string
  from: string
  overview: string
  outlook: string
  skills: string[]
  project: string
  steps: string[]
  source: { label: string; url: string }
}

export const paths: CareerPath[] = [
  {
    title: 'Applied AI Engineer',
    category: 'Engineering',
    from: 'Web development or test automation',
    overview:
      'Connect models to company data, trace wrong answers and keep response times and costs predictable.',
    outlook:
      'Employers in the World Economic Forum survey expect AI specialists and software developers to be among the fastest-growing roles through 2030.',
    skills: ['Python', 'APIs', 'Search', 'Automated testing'],
    project: 'Build a help center assistant that cites the exact page behind each answer.',
    steps: [
      'Write 20 questions about a public manual. Include five the manual cannot answer.',
      'Compare keyword search with an AI answer that quotes the matching passage.',
      'Publish the code, citation accuracy, response times and examples where the assistant should decline to answer.',
    ],
    source: {
      label: 'World Economic Forum · Future of Jobs 2025',
      url: 'https://www.weforum.org/publications/the-future-of-jobs-report-2025',
    },
  },
  {
    title: 'AI Evaluation Researcher',
    category: 'Research',
    from: 'Academic research, statistics or quality assurance',
    overview:
      'Design tests for model behavior, repeat experiments and explain which conclusions the evidence supports.',
    outlook:
      'Stanford reports that some AI tests now take only months to become too easy. Testing unfamiliar tasks can reveal differences that scores on older tests miss.',
    skills: ['Experiment design', 'Python', 'Statistics', 'Error analysis'],
    project: 'Test how often an assistant changes its answer when a question is reworded.',
    steps: [
      'Write 30 questions with verifiable answers and a second phrasing for each.',
      'Run both versions three times with fixed model settings and score against your answer key.',
      'Share a reproducible notebook with disagreement rates, sample errors and limits of the study.',
    ],
    source: {
      label: 'Stanford AI Index 2026 · Technical performance',
      url: 'https://hai.stanford.edu/ai-index/2026-ai-index-report/technical-performance',
    },
  },
  {
    title: 'AI Interaction Designer',
    category: 'Design',
    from: 'UX design, content design or user research',
    overview:
      'Prototype how people direct an assistant, inspect its work and correct a mistake without starting over.',
    outlook:
      'Microsoft’s agent design guidance treats recovery from errors as a core part of the experience. Show how users regain control when an agent misunderstands them.',
    skills: ['Prototyping', 'UX writing', 'Accessibility', 'Usability testing'],
    project: 'Design a calendar assistant that catches a time zone error before an invitation goes out.',
    steps: [
      'Sketch the request, time zone preview, edit and confirmation screens.',
      'Ask five volunteers to spot and correct a wrong time in a clickable prototype.',
      'Report how many succeeded unaided and show which design change fixed the biggest obstacle.',
    ],
    source: {
      label: 'Microsoft Learn · Human-centered design for agents',
      url: 'https://learn.microsoft.com/en-us/agents/design-guidelines/human-centered-design',
    },
  },
  {
    title: 'AI Product Manager',
    category: 'Product',
    from: 'Product management, business analysis or customer support',
    overview:
      'Choose a customer problem, define acceptable errors and decide whether a pilot deserves a wider release.',
    outlook:
      'In 2025, 88% of organizations surveyed reported using AI. In most business functions, fewer than 10% had deployed agents at scale.',
    skills: ['User interviews', 'Product metrics', 'Experiment design', 'Prioritization'],
    project: 'Write a launch recommendation for an assistant that routes support tickets.',
    steps: [
      'Create 40 fictional tickets and assign the correct team to each in advance.',
      'Compare simple routing rules with AI. Track wrong transfers, review time and cost per ticket.',
      'Write a one-page decision memo with a release threshold and a plan for routing uncertain cases to staff.',
    ],
    source: {
      label: 'Stanford AI Index 2026 · Economy',
      url: 'https://hai.stanford.edu/ai-index/2026-ai-index-report/economy',
    },
  },
  {
    title: 'AI Data Quality Analyst',
    category: 'Data',
    from: 'Translation, data analysis or editorial review',
    overview:
      'Write labeling instructions, compare reviewers’ decisions and find gaps in the examples used to test models.',
    outlook:
      'Stanford highlights a Slovenian study where several models lost nearly half their accuracy on a regional dialect. A single overall score can hide local problems.',
    skills: ['Spreadsheets', 'SQL', 'Data labeling', 'Sampling'],
    project: 'Create a small test set for a support chatbot in two varieties of a language you know.',
    steps: [
      'Write 25 pairs of fictional requests that express the same intent in different words.',
      'Ask a second fluent reviewer to label each request independently. Record disagreements.',
      'Revise the labeling guide and chart the chatbot’s accuracy for each variety and request type.',
    ],
    source: {
      label: 'Stanford AI Index 2026 · Responsible AI',
      url: 'https://hai.stanford.edu/ai-index/2026-ai-index-report/responsible-ai',
    },
  },
  {
    title: 'AI Adoption Consultant',
    category: 'Business',
    from: 'Consulting, customer success or training',
    overview:
      'Shadow a team, identify repetitive work and coach staff through a small AI pilot with measurable goals.',
    outlook:
      'In the World Economic Forum’s 2025 survey, 85% of employers planned to prioritize staff training through 2030. A practical workshop can demonstrate this skill.',
    skills: ['Process mapping', 'Facilitation', 'Cost modeling', 'Change management'],
    project: 'Prepare a workshop on turning meeting notes into a list of assigned tasks.',
    steps: [
      'Write three fictional meeting transcripts and a checklist of decisions, owners and dates.',
      'Time volunteers completing the task with and without AI, including time spent on corrections.',
      'Deliver a training guide and a cost estimate that shows how often the tool must be used to break even.',
    ],
    source: {
      label: 'World Economic Forum · Future of Jobs 2025',
      url: 'https://www.weforum.org/publications/the-future-of-jobs-report-2025',
    },
  },
  {
    title: 'AI Governance Analyst',
    category: 'Operations',
    from: 'Compliance, internal audit or service operations',
    overview:
      'Track where teams use AI, document potential failures and coordinate who reviews incidents and signs off on fixes.',
    outlook:
      'Stanford’s 2026 AI Index reports 17% growth in AI governance roles in 2025. Teams still cite gaps in knowledge and budget as barriers.',
    skills: ['Risk assessment', 'Documentation', 'Incident review', 'Process design'],
    project: 'Create a review process for a customer-facing chatbot that gives incorrect refund advice.',
    steps: [
      'Draft a fictional refund policy and ten test conversations, including exceptions.',
      'Record each failure, its likely impact, a responsible owner and when staff must take over.',
      'Run a mock incident and publish a checklist for pausing, correcting and retesting the bot.',
    ],
    source: {
      label: 'Stanford AI Index 2026 · Responsible AI',
      url: 'https://hai.stanford.edu/ai-index/2026-ai-index-report/responsible-ai',
    },
  },
  {
    title: 'AI Content Strategist',
    category: 'Marketing',
    from: 'Copywriting, brand marketing or social media',
    overview:
      'Develop campaign briefs, check AI-generated claims and test how audiences respond to the finished work.',
    outlook:
      'IAB’s 2026 survey found that ad executives overestimated how positively younger audiences viewed AI-generated ads. Testing audience trust can inform creative decisions.',
    skills: ['Copywriting', 'Fact-checking', 'Audience research', 'Campaign testing'],
    project: 'Test two ways to explain AI use in a campaign for a fictional travel app.',
    steps: [
      'Write a product fact sheet, draft an ad with AI and document every correction.',
      'Create two versions that differ only in the wording of the AI disclosure.',
      'Ask volunteers what they understood and trusted. Present the feedback and revised copy alongside the original.',
    ],
    source: {
      label: 'IAB · The AI Ad Gap Widens, 2026',
      url: 'https://www.iab.com/insights/the-ai-gap-widens/',
    },
  },
]
