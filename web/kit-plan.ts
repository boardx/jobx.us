import { e, icon, request, flash } from './ui'
import { kitChannel, type KitAction } from '../src/kit-events'
import { interviewCost, planFor, tracks, skillOptions } from '../src/kit-planner'

const options = Object.values(tracks)
export function countPlan(action: KitAction, via: string) {
  void request('/api/kit/activity', { action, channel: kitChannel(via) }).catch(() => {})
}

export function planner(input: URLSearchParams) {
  const selected =
    options.find((t) => t.slug === input.get('track') || t.role === input.get('role')) ?? tracks.delivery
  const other = input.get('role') && !options.some((t) => t.role === input.get('role'))
  const field = (k: string, max: number, example: string) => e((input.get(k) || example).slice(0, max))
  return `<fieldset id="jkBrief">
  <legend class="jklabel">01 &nbsp; / &nbsp; Role brief</legend>
  <h2>Plan your interview</h2>
  <p>Try this example or describe your own workflow.</p>
  <label>Role<select name="role">${options.map((t) => `<option ${t === selected ? 'selected' : ''}>${e(t.role)}</option>`).join('')}<option value="" ${other ? 'selected' : ''}>Other role</option></select></label>
  <label id="jkCustom" ${other ? '' : 'hidden'}>Role title<input name="customRole" minlength="2" maxlength="90" value="${field('role', 90, '')}" required ${other ? '' : 'disabled'}></label>
  <div class="jkpair">
  <label>Level<select name="level"><option>Senior</option><option>Mid-level</option><option>Lead</option><option>Entry</option></select></label>
  <label>Skill to assess<input name="focus" list="skills" required minlength="2" maxlength="90" value="${field('focus', 90, selected.focus)}"></label>
  </div>
  <datalist id="skills">${skillOptions.map((s) => '<option>' + s + '</option>').join('')}</datalist>
  <label>What should this person improve?<textarea rows="3" name="workflow" minlength="12" maxlength="500" required aria-describedby="jkHint">${field('workflow', 500, selected.workflow)}</textarea></label>
  <div class="jktools"><small id="jkHint">Leave out names and private data.</small><button class="link" type="button" id="jkReset">Use role example</button></div>
  <button type="submit" id="jkPlan" class="btn">Preview free plan ${icon('ArrowRight', 17)}</button>
  <small class="jkcenter">No email or card needed. Your brief stays in this tab.</small>
  </fieldset>
  <section id="jkOutline" hidden></section>`
}

export function setupPlanner(
  f: HTMLFormElement,
  via: string,
  recovery: boolean,
  download: (name: string, body: string) => void,
) {
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => f.querySelector<T>(selector)!
  const brief = find<HTMLFieldSetElement>('#jkBrief')
  const buyer = find<HTMLFieldSetElement>('#jkBuyer')
  const outline = find('#jkOutline')
  const role = find<HTMLSelectElement>('[name=role]')
  const custom = find<HTMLInputElement>('[name=customRole]')
  const focus = find<HTMLInputElement>('[name=focus]')
  const workflow = find<HTMLTextAreaElement>('[name=workflow]')
  const level = find<HTMLSelectElement>('[name=level]')
  const error = find('#jkError')
  const track = () =>
    options[role.selectedIndex] ??
    planFor({ role: custom.value, level: level.value, focus: focus.value, workflow: workflow.value }).track
  const report = (name: KitAction) => countPlan(name, via)
  let untouched = !new URLSearchParams(location.search).has('workflow')
  focus.oninput = workflow.oninput = () => {
    untouched = false
    error.textContent = ''
  }
  const example = () => {
    workflow.value = track().workflow
    focus.value = track().focus
    untouched = true
    error.textContent = ''
  }
  role.onchange = () => {
    custom.disabled = find('#jkCustom').hidden = !!role.value
    if (untouched && role.value) example()
    if (!role.value) custom.focus()
  }
  find('#jkReset').onclick = () => {
    example()
    workflow.focus()
  }
  buyer.hidden = buyer.disabled = !recovery
  if (recovery) {
    find('#jkPlan').hidden = true
    brief.querySelector('.jkcenter')?.remove()
    brief.querySelector('h2')!.textContent = 'Complete your paid brief'
    return () => true
  }
  function edit() {
    outline.hidden = true
    outline.replaceChildren()
    buyer.hidden = buyer.disabled = true
    brief.hidden = false
    find<HTMLInputElement>('[name=authority]').checked = false
    find<HTMLInputElement>('[name=consent]').checked = false
    error.textContent = ''
    role.focus()
    report('edit')
  }
  function preview() {
    const text = workflow.value.trim()
    if (
      (role.value || custom.value).trim().length < 2 ||
      text.length < 12 ||
      focus.value.trim().length < 2 ||
      /https?:\/\/|[\w.-]+@[\w.-]+|\d{9,}/i.test(text + ' ' + focus.value)
    ) {
      error.textContent =
        'Use a skill and a workflow of at least 12 characters. Remove links, email addresses and identifiers.'
      return
    }
    error.textContent = ''
    const plan = planFor({
      role: role.value || custom.value,
      focus: focus.value,
      level: level.value,
      workflow: text,
    })
    const { track: t, skill, topic, level: l, opening, alerts } = plan
    const schedule = [
      ['05', 'Set the scene', opening],
      [
        '15',
        'Work through the evidence',
        'Compare a routine case with an exception. Ask which fact changes the decision.',
      ],
      ['10', 'Make a work sample', t.artifact],
      ['05', 'Change one constraint', 'A dependency becomes unavailable. What can still go ahead?'],
      [
        '10',
        'Discuss the trade-off',
        'Ask for one way to check ' + skill.toLowerCase() + ' before the next release.',
      ],
    ]
    const body = [
      '# ' + t.role + ' · Free panel plan',
      l + ' · ' + skill + ' · ' + topic,
      ...alerts,
      ...schedule.map(([min, title, detail]) => '## ' + title + ' · ' + min + ' min\n' + detail),
      'Free discussion guide: https://jobx.us/interview-guides/' + t.slug,
    ].join('\n\n')
    brief.hidden = true
    outline.hidden = false
    outline.innerHTML = `<div class="jkrow"><span class="jklabel">02 &nbsp; / &nbsp; Free plan</span><button class="link" id="jkEdit" type="button">Edit brief</button></div>
    <h2 tabindex="-1">${e(t.role)}</h2>
    <p>${e(l)} · ${e(skill)} · ${e(topic)}</p>
    ${alerts.map((x) => '<p class="jkwarn">' + e(x) + '</p>').join('')}
    <ol class="jktimes">${schedule.map(([min, title, detail]) => `<li><span>${min} min</span><div><b>${e(title)}</b><p>${e(detail)}</p></div></li>`).join('')}</ol>
    <div class="jktools"><button type="button" class="link" id="jkExport">${icon('ArrowRight', 15)} Save plan (.md)</button>
    <a class="link" href="/interview-guides/${t.slug}">Free role guide ${icon('ArrowUpRight', 15)}</a></div>
    <div class="jkupgrade"><h3>Want the ready-to-run kit?</h3>
    <p>Get 12 cases, a candidate handout and a private reviewer guide. One role for $499 USD, paid once.</p>
    <details id="jkBudget"><summary>Estimate cost per interview</summary><label>Interviews for this role<input type="number" id="jkCount" min="1" max="1000" value="5"></label><p role="status" id="jkCost"></p></details>
    <details id="jkApproval"><summary>Need your manager’s approval?</summary>
    <p>Share a public example. This note leaves out your typed brief and any order link.</p>
    <textarea rows="5" readonly aria-label="Approval note">${e(plan.note)}</textarea>
    <button type="button" id="jkNote" class="link">${icon('Copy', 16)} Copy approval note</button></details>
    <button class="btn" type="button" id="jkDetails">Review the $499 kit ${icon('ArrowRight', 17)}</button></div>`
    find('#jkEdit').onclick = edit
    find('#jkExport').onclick = () => {
      download('panel-plan', body)
      report('export')
    }
    find('#jkNote').onclick = async () => {
      try {
        await navigator.clipboard.writeText(plan.note)
        flash('Approval note copied')
        report('approval')
      } catch {
        const area = find<HTMLTextAreaElement>('#jkApproval textarea')
        area.focus()
        area.select()
        flash('Text selected. Use your device’s Copy command.')
      }
    }
    const n = find<HTMLInputElement>('#jkCount')
    const update = () => {
      const price = interviewCost(n.valueAsNumber)
      find('#jkCost').textContent = price
        ? '$' + price + ' per interview at this volume. Total price stays $499.'
        : 'Enter a whole number from 1 to 1,000.'
    }
    n.oninput = update
    n.onkeydown = (ev) => {
      if (ev.key === 'Enter') ev.preventDefault()
    }
    update()
    const budget = find<HTMLDetailsElement>('#jkBudget')
    budget.ontoggle = () => {
      if (budget.open) report('budget')
    }
    find('#jkDetails').onclick = () => {
      n.disabled = true
      outline.hidden = true
      buyer.disabled = buyer.hidden = false
      find('#jkReview').textContent = [t.role, l, skill, topic].join(' · ')
      find('#jkBack').onclick = () => {
        n.disabled = false
        buyer.hidden = buyer.disabled = true
        outline.hidden = false
        error.textContent = ''
        find('#jkDetails').focus()
      }
      find('#jkBuyer h2').focus()
      report('details')
    }
    find('#jkOutline h2').focus()
    f.scrollIntoView({ block: 'start' })
    report('plan')
    if (alerts.length) report('mismatch')
  }
  return () => {
    if (!brief.hidden) {
      preview()
      return false
    }
    return !buyer.hidden
  }
}
