import test from 'node:test'
import assert from 'node:assert/strict'
import { paper } from '../web/kit-reader'
import { buildKit } from '../src/kit-content'
import { demoCatalogue } from '../src/kit-demo'

test('Printable kits show only one audience, no executable content or active URLs', async () => {
  const kit = await buildKit(
    {
      role: 'AI Product Manager',
      level: 'Senior',
      focus: 'reliability',
      workflow: 'Review the training knowledge base.',
    },
    demoCatalogue,
  )
  const [candidate, team] = kit.markdown.split('\n## Interviewer guide\n').map(paper)
  assert.match(candidate, /<h1>Candidate handout<\/h1>/)
  const ids = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))
  for (const section of [candidate, team]) {
    assert.deepEqual(
      [...section.matchAll(/<tr><td>(\d\d)<\/td>/g)].map((row) => row[1]),
      ids,
    )
  }
  assert.doesNotMatch(candidate, /reference decisions|interviewer guide|private answer key|<pre>/i)
  assert.match(team, /<pre><code>/)
  assert.match(team, /Human review rubric/)
  assert.doesNotMatch(
    paper('## <img src=x>\n| hi |\n| -- |\n| <script> |\n\n**<form>** [test](https://example.com)'),
    /<(?:a |img|script|form)/,
  )
})
