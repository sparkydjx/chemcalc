import './style.css'
import {
  dosageRate,
  dosagePpm,
  dosageBblsPerDay,
  milsDosageGallons,
  milsDosageTargetMils,
  milsDosageDiameterIn,
  milsDosageLengthMiles,
  displacementBbls,
  displacementWithEndCapsBbls,
  displacementDiameterInWithEndCaps,
  displacementLengthFtWithEndCaps,
  liquidVelocityFps,
  liquidRateBblsPerDay,
  liquidDiameterIn,
  contactTimeSec,
  gasVelocityFps,
  gasRateMcfdFromVelocity,
  gasDiameterIn,
  gasPressurePsig,
  ionLbsPerDay,
  ionMgLFromLbs,
  ionVolumeFromLbs,
  scavengerEfficiency,
  scavengerInjectionRate,
  scavengerGasRateMcfd,
  scavengerH2sPpm,
  liquidPressurePsi,
  liquidDensityFromPressure,
  liquidHeightFromPressure,
  cylinderVolumeAboveOffsetBbls,
  headAboveValveFt,
  maxCylinderLiquidHeightFt,
  liquidHeightFromVolumeAboveOffsetFt,
  tankVolumeTable,
  calculateApiRp14E,
  toInches,
  fromInches,
  toMils,
  fromMils,
  toFeet,
  fromFeet,
  toBbls,
  fromBbls,
  toFps,
  fromFps,
  fromSeconds,
  toMcfd,
  fromMcfd,
  toLbPerFt3,
  fromLbPerFt3,
  toGasDensityLbPerFt3,
  toHeightFeet,
  fromHeightFeet,
  toPsi,
  fromPsi,
  rateToGalsPerDay,
  galsPerDayToRate,
  formatResult,
  parseNumString,
  type RateUnit,
  type DiaUnit,
  type LenUnit,
  type ThicknessUnit,
  type VolUnit,
  type VelUnit,
  type TimeUnit,
  type GasRateUnit,
  type DensityUnit,
  type GasDensityUnit,
  type HeightUnit,
  type PressureUnit,
  type CylinderOrientation,
  type EndCapType,
} from './calculations'
import {
  runFullCalculation,
  bblPerDayToFt3PerS,
  stdGasRateToFt3PerS,
  stdToInSituGasRateFt3PerS,
  type WellInputs,
  type StdGasRateUnit,
} from './multiphase'

type CalcId =
  | 'home'
  | 'dosage'
  | 'pipeline-dosage'
  | 'displacement'
  | 'liquid-velocity'
  | 'gas-velocity'
  | 'ion-lbs'
  | 'scavenger-efficiency'
  | 'tank-volume'
  | 'erosional-velocity'
  | 'multiphase'

const CALCS: { id: Exclude<CalcId, 'home'>; title: string; blurb: string }[] = [
  {
    id: 'dosage',
    title: 'Production Dosage Calculation',
    blurb: 'PPM, barrels/day, and injection rate — optionally with liquid or gas velocity',
  },
  {
    id: 'pipeline-dosage',
    title: 'Pipeline Dosage Calculation',
    blurb:
      'PPM and injection rate from line volume (diameter × length), optional liquid hold-up, plus mils dosage — optionally with velocity',
  },
  {
    id: 'liquid-velocity',
    title: 'Liquid Velocity',
    blurb: 'Flow rate, diameter, velocity, and contact time',
  },
  {
    id: 'gas-velocity',
    title: 'Gas Velocity',
    blurb: 'Gas rate, diameter, pressure, velocity, and contact time',
  },
  {
    id: 'ion-lbs',
    title: 'mg/L to Lbs/Day',
    blurb: 'Concentration, volume, and lbs/day — solve for any',
  },
  {
    id: 'scavenger-efficiency',
    title: 'Scavenger Efficiency',
    blurb: 'H₂S, gas rate, injection, or % efficiency — solve for any',
  },
  {
    id: 'displacement',
    title: 'Volume Displacement',
    blurb: 'Diameter, length, end caps, and volume — solve for any',
  },
  {
    id: 'tank-volume',
    title: 'Tank Volume',
    blurb: 'Cylinder volume, liquid height, density, pressure, and valve offset',
  },
  {
    id: 'erosional-velocity',
    title: 'Erosional Velocity (API RP 14E)',
    blurb: 'Mixture density, erosional limit, and superficial velocities',
  },
  {
    id: 'multiphase',
    title: 'Vertical Multiphase Flow',
    blurb: 'Regime, entrainment, film, and wall shear for NORSOK M-506',
  },
]

const app = document.querySelector<HTMLDivElement>('#app')!

function num(el: HTMLInputElement): number {
  return parseNumString(el.value)
}

function setNum(el: HTMLInputElement, value: number): void {
  const formatted = formatResult(value)
  el.value = formatted === '—' ? '' : formatted
}

/** Re-apply thousands commas after the user finishes editing (preserve exact value). */
function formatNumInput(el: HTMLInputElement): void {
  const v = num(el)
  if (!Number.isFinite(v)) return
  el.value = v.toLocaleString('en-US', { maximumFractionDigits: 20 })
}

function displayValue(value: number | string): string {
  if (typeof value === 'number') {
    return value.toLocaleString('en-US', { maximumFractionDigits: 20 })
  }
  return value
}

type UnitOption = { value: string; label: string }

type FieldOpts = {
  id: string
  value: number | string
  step?: string
  min?: string
  unit?: string
  unitOptions?: UnitOption[]
  unitId?: string
  unitValue?: string
  /** Variable key for solve-for; omit to hide checkbox. */
  solveKey?: string
  solved?: boolean
  /** Short plain-language explanation shown when the ? link is clicked. */
  help?: string
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Clickable ? that expands a short explanation under the field label. */
function helpLink(label: string, help?: string): string {
  if (!help) return ''
  return `
    <details class="field-help">
      <summary aria-label="Explain ${escapeHtml(label)}">?</summary>
      <p class="field-help-body">${escapeHtml(help)}</p>
    </details>
  `
}

/** Keep unit dropdowns alphanumeric by label for existing and future menus. */
function sortUnitOptions(options: UnitOption[]): UnitOption[] {
  const key = (label: string) => label.normalize('NFKD')
  return [...options].sort((a, b) =>
    key(a.label).localeCompare(key(b.label), undefined, {
      numeric: true,
      sensitivity: 'base',
    }),
  )
}

function field(label: string, opts: FieldOpts): string {
  let unitHtml = ''
  if (opts.unitOptions && opts.unitId) {
    unitHtml = `<select id="${opts.unitId}" aria-label="${label} units">
          ${sortUnitOptions(opts.unitOptions)
            .map(
              (u) =>
                `<option value="${u.value}"${u.value === opts.unitValue ? ' selected' : ''}>${u.label}</option>`,
            )
            .join('')}
        </select>`
  } else if (opts.unit) {
    unitHtml = `<span class="unit-static">${opts.unit}</span>`
  }

  const solveHtml =
    opts.solveKey !== undefined
      ? `<label class="solve-toggle" title="Solve for ${label}">
          <input
            type="checkbox"
            class="solve-check"
            data-solve="${opts.solveKey}"
            ${opts.solved ? 'checked' : ''}
            aria-label="Solve for ${label}"
          />
          <span>Solve</span>
        </label>`
      : ''

  return `
    <div class="field${opts.solved ? ' is-solved' : ''}" data-field="${opts.solveKey ?? opts.id}">
      <div class="field-header">
        <span class="field-label-row">
          <span class="field-label">${label}</span>
          ${helpLink(label, opts.help)}
        </span>
        ${solveHtml}
      </div>
      <span class="field-controls">
        <input
          id="${opts.id}"
          class="num-input"
          type="text"
          inputmode="decimal"
          value="${displayValue(opts.value)}"
          autocomplete="off"
          spellcheck="false"
          ${opts.solved ? 'readonly tabindex="-1"' : ''}
        />
        ${unitHtml}
      </span>
    </div>
  `
}

/** Read-only text output (regime labels, yes/no flags). */
function textOut(
  label: string,
  id: string,
  unit?: string,
  help?: string,
): string {
  return `
    <div class="field is-solved" data-field="${id}">
      <div class="field-header">
        <span class="field-label-row">
          <span class="field-label">${label}</span>
          ${helpLink(label, help)}
        </span>
      </div>
      <span class="field-controls">
        <input id="${id}" type="text" readonly tabindex="-1" value="" />
        ${unit ? `<span class="unit-static">${unit}</span>` : ''}
      </span>
    </div>
  `
}

function sectionTitle(title: string): string {
  return `<p class="form-section-title">${title}</p>`
}

function shell(
  title: string,
  body: string,
  showBack: boolean,
  hint = 'Check <strong>Solve</strong> next to the variable you want to find',
): string {
  return `
    <main class="shell">
      <header class="brand">
        ${showBack ? `<button type="button" class="back" id="back" aria-label="Back to calculators">←</button>` : ''}
        <div class="brand-text">
          <h1>${showBack ? title : 'ChemCalc'}</h1>
          ${showBack ? `<p class="hint">${hint}</p>` : '<p>Oilfield chemistry &amp; line calculations</p>'}
        </div>
      </header>
      <section class="workspace" aria-label="${title}">
        ${body}
      </section>
    </main>
  `
}

function renderHome(): void {
  const list = CALCS.map(
    (c) => `
      <button type="button" class="calc-link" data-calc="${c.id}">
        <span class="calc-link-title">${c.title}</span>
        <span class="calc-link-blurb">${c.blurb}</span>
      </button>
    `,
  ).join('')

  app.innerHTML = shell(
    'ChemCalc',
    `<nav class="calc-nav" aria-label="Calculators">${list}</nav>`,
    false,
  )

  app.querySelectorAll<HTMLButtonElement>('[data-calc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigate(btn.dataset.calc as CalcId)
    })
  })
}

function wireBack(): void {
  app.querySelector('#back')?.addEventListener('click', () => navigate('home'))
}

/** Only one field-help tip open at a time. */
function wireFieldHelp(): void {
  app.querySelectorAll<HTMLDetailsElement>('details.field-help').forEach((el) => {
    el.addEventListener('toggle', () => {
      if (!el.open) return
      app.querySelectorAll<HTMLDetailsElement>('details.field-help').forEach((other) => {
        if (other !== el) other.open = false
      })
    })
  })
}

/** Exclusive solve-for checkboxes + live recalculation. */
function wireSolveForm(
  defaultSolve: string,
  inputIds: string[],
  compute: (solveFor: string) => void,
  root: ParentNode = app,
): { getSolveFor: () => string; run: () => void } {
  let solveFor = defaultSolve

  const applySolveUi = () => {
    root.querySelectorAll<HTMLElement>('.field[data-field]').forEach((wrap) => {
      const check = wrap.querySelector<HTMLInputElement>('.solve-check')
      // Always-output fields (no Solve checkbox) keep their initial readonly state.
      if (!check) return
      const key = wrap.dataset.field!
      const isSolved = key === solveFor
      wrap.classList.toggle('is-solved', isSolved)
      const input = wrap.querySelector<HTMLInputElement>('input.num-input')
      if (input) {
        input.readOnly = isSolved
        if (isSolved) input.tabIndex = -1
        else input.removeAttribute('tabindex')
      }
      check.checked = isSolved
    })
  }

  root.querySelectorAll<HTMLInputElement>('.solve-check').forEach((check) => {
    check.addEventListener('change', () => {
      if (check.checked) {
        solveFor = check.dataset.solve!
      } else if (check.dataset.solve === solveFor) {
        // Keep exactly one selected
        check.checked = true
        return
      }
      applySolveUi()
      compute(solveFor)
    })
  })

  const run = () => compute(solveFor)
  for (const id of inputIds) {
    const el = app.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`)
    el?.addEventListener('input', run)
    el?.addEventListener('change', run)
    if (el instanceof HTMLInputElement && el.classList.contains('num-input')) {
      el.addEventListener('blur', () => {
        formatNumInput(el)
        run()
      })
    }
  }

  applySolveUi()
  run()
  return { getSolveFor: () => solveFor, run }
}

/** Mutually exclusive include checkboxes (e.g. liquid vs gas velocity on dosage). */
function includeOption(id: string, label: string, help?: string): string {
  return `
    <label class="include-option">
      <input type="checkbox" id="${id}" />
      <span class="include-option-text">
        <span class="include-option-label">${escapeHtml(label)}</span>
        ${help ? `<span class="include-option-help">${escapeHtml(help)}</span>` : ''}
      </span>
    </label>
  `
}

function renderDosage(
  title: string = 'Production Dosage Calculation',
  opts: { milsFilm?: boolean } = {},
): void {
  const showMilsFilm = opts.milsFilm === true
  // Shared with PPM and Film Thickness Continuous injection rate fields.
  const injectionRateUnits: UnitOption[] = [
    { value: 'Gals/Day', label: 'Gals/Day' },
    { value: 'Gals/Hr', label: 'Gals/Hr' },
    { value: 'Gals/Min', label: 'Gals/Min' },
    { value: 'Bbls/Day', label: 'Bbls/Day' },
    { value: 'L/Day', label: 'L/Day' },
    { value: 'L/Hr', label: 'L/Hr' },
    { value: 'L/Min', label: 'L/Min' },
    { value: 'mL/Min', label: 'mL/Min' },
    { value: 'Qrts/Day', label: 'Qrts/Day' },
    { value: 'Qrts/Hr', label: 'Qrts/Hr' },
    { value: 'Qrts/Min', label: 'Qrts/Min' },
  ]
  // Film Thickness Batch uses total chemical volume (not a rate).
  const filmBatchVolumeUnits: UnitOption[] = [
    { value: 'Bbls', label: 'Bbls' },
    { value: 'm3', label: 'm³' },
    { value: 'Gals', label: 'Gals' },
    { value: 'Qrts', label: 'Qrts' },
    { value: 'L', label: 'L' },
  ]
  const injectionRateField = field('Injection rate', {
    id: 'rate',
    value: '',
    min: '0',
    unitOptions: injectionRateUnits,
    unitId: 'rate-unit',
    unitValue: 'Gals/Day',
    solveKey: 'rate',
    solved: true,
  })
  const holdupFieldHtml = `
          <div class="field" data-field="holdup" id="holdup-field">
            <div class="field-header">
              <span class="field-label-row">
                <span class="field-label">Percent liquid hold-up</span>
                ${helpLink(
                  'Percent liquid hold-up',
                  'When Use is selected, line volume for PPM dosage is multiplied by this percent (volume × percent ÷ 100). Deselect to use full line volume.',
                )}
              </span>
              <label class="solve-toggle" title="Apply percent liquid hold-up">
                <input
                  type="checkbox"
                  id="include-holdup"
                  aria-label="Use percent liquid hold-up"
                />
                <span>Use</span>
              </label>
            </div>
            <span class="field-controls">
              <input
                id="holdup-pct"
                class="num-input"
                type="text"
                inputmode="decimal"
                value="${displayValue(100)}"
                autocomplete="off"
                spellcheck="false"
                disabled
              />
              <span class="unit-static">%</span>
            </span>
          </div>`
  app.innerHTML = shell(
    title,
    `
      <form class="calc-form" id="form">
        ${
          showMilsFilm
            ? `
        <div class="field" data-field="dosage-mode">
          <div class="field-header">
            <span class="field-label-row">
              <span class="field-label">Calculation</span>
              ${helpLink(
                'Calculation',
                'Choose PPM dosage (with optional percent liquid hold-up) or film thickness dosage (batch or continuous treatment, target mils, and gallons chemical).',
              )}
            </span>
          </div>
          <span class="field-controls">
            <select id="dosage-mode" class="mode-select" aria-label="Calculation type">
              <option value="ppm" selected>PPM</option>
              <option value="film">Film Thickness (mil)</option>
            </select>
          </span>
        </div>

        <div id="ppm-mode-panel" class="mode-panel">
          ${sectionTitle('PPM')}
          <div id="dosage-fields">
            ${field('PPM', {
              id: 'ppm',
              value: 240,
              min: '0',
              unit: 'PPM',
              solveKey: 'ppm',
            })}
            ${holdupFieldHtml}
            <div id="pipeline-shared-block">
              ${sectionTitle('Pipeline')}
              <div id="pipeline-shared-fields">
                ${field('Diameter', {
                  id: 'mf-dia',
                  value: 12,
                  min: '0',
                  unitOptions: [
                    { value: 'in', label: 'in' },
                    { value: 'mm', label: 'mm' },
                  ],
                  unitId: 'mf-dia-unit',
                  unitValue: 'in',
                  solveKey: 'dia',
                  help: 'Inside diameter of the pipeline. Used for line volume (PPM), mils dosage (Film Thickness), and liquid or gas velocity when included. Formula uses inches.',
                })}
                ${field('Line length', {
                  id: 'mf-len',
                  value: 1,
                  min: '0',
                  unitOptions: [
                    { value: 'miles', label: 'miles' },
                    { value: 'km', label: 'km' },
                    { value: 'ft', label: 'ft' },
                    { value: 'm', label: 'm' },
                  ],
                  unitId: 'mf-len-unit',
                  unitValue: 'miles',
                  solveKey: 'len',
                  help: 'Pipeline length. Used for line volume (PPM), mils dosage (Film Thickness), and contact time when velocity is included. Film volume in gallons = π × (r² − (r − t)²) × length ÷ 231, with radius r, film thickness t, and length in inches.',
                })}
              </div>
            </div>
            ${field('Volume', {
              id: 'bbls',
              value: '',
              min: '0',
              unitOptions: [
                { value: 'Bbls', label: 'Bbls' },
                { value: 'Gals', label: 'Gals' },
                { value: 'L', label: 'L' },
                { value: 'm3', label: 'm³' },
              ],
              unitId: 'vol-unit',
              unitValue: 'Bbls',
              solved: true,
              help: 'Line fill volume from Diameter and Line length: (ID/24)² × length (ft) × 7.4805 / 42 × π. When Percent liquid hold-up is used, this is multiplied by that percent.',
            })}
            ${injectionRateField}
          </div>
        </div>

        <div id="film-mode-panel" class="mode-panel" hidden>
          ${sectionTitle('Film Thickness')}
          <div class="field" data-field="film-treat-mode">
            <div class="field-header">
              <span class="field-label-row">
                <span class="field-label">Treatment</span>
                ${helpLink(
                  'Treatment',
                  'Continuous applies an ongoing film dosage (uses treatment duration). Batch applies a one-time film treatment without a duration interval.',
                )}
              </span>
            </div>
            <div
              class="segmented-toggle"
              role="radiogroup"
              aria-label="Film treatment type"
            >
              <label class="segmented-option">
                <input
                  type="radio"
                  name="film-treat-mode"
                  id="film-treat-batch"
                  value="batch"
                />
                <span>Batch</span>
              </label>
              <label class="segmented-option">
                <input
                  type="radio"
                  name="film-treat-mode"
                  id="film-treat-continuous"
                  value="continuous"
                  checked
                />
                <span>Continuous</span>
              </label>
            </div>
          </div>
          <div id="mils-film-fields">
            <div id="film-mils-freq-fields">
              ${field('Target Thickness', {
                id: 'mf-mils',
                value: 1,
                min: '0',
                unitOptions: [
                  { value: 'mils', label: 'mils' },
                  { value: 'um', label: 'μm' },
                ],
                unitId: 'mf-mils-unit',
                unitValue: 'mils',
                solveKey: 'mils',
                help: 'Target film thickness on the pipe wall. The film reduces the pipe radius by this amount. 1 mil = 0.001 in = 25.4 μm.',
              })}
              ${field('Treatment duration', {
                id: 'mf-freq',
                value: 30,
                min: '0',
                unit: 'days',
                help: 'How long the continuous film treatment lasts, in days.',
              })}
            </div>
            ${field('Injection rate', {
              id: 'mf-gals',
              value: '',
              min: '0',
              unitOptions: injectionRateUnits,
              unitId: 'mf-gals-unit',
              unitValue: 'Gals/Day',
              solveKey: 'gals',
              solved: true,
              help: 'Film volume in gallons = π × (r² − (r − t)²) × length ÷ 231, with radius r, film thickness t, and length in inches. Continuous divides this by treatment duration. Batch uses the total volume.',
            })}
          </div>
        </div>
        `
            : `
        <div id="dosage-fields">
          ${field('PPM', {
            id: 'ppm',
            value: 240,
            min: '0',
            unit: 'PPM',
            solveKey: 'ppm',
          })}
          ${field('Volume', {
            id: 'bbls',
            value: 100,
            min: '0',
            unitOptions: [
              { value: 'Bbls', label: 'Bbls/Day' },
              { value: 'm3', label: 'm³/Day' },
            ],
            unitId: 'vol-unit',
            unitValue: 'Bbls',
            solveKey: 'bbls',
            help: 'Treated fluid volume rate. When Liquid Velocity is included, this is also the flow rate used for velocity and contact time.',
          })}
          ${injectionRateField}
        </div>
        `
        }

        ${sectionTitle('Velocity')}
        <div class="include-options" role="group" aria-label="Include velocity calculator">
          ${includeOption(
            'include-liquid',
            'Liquid Velocity',
            showMilsFilm
              ? 'Velocity and contact time from a liquid flow rate and the diameter/length above'
              : 'Pipe diameter, velocity, and contact time from the volume above',
          )}
          ${includeOption(
            'include-gas',
            'Gas Velocity',
            showMilsFilm
              ? 'Gas rate, pressure, velocity, and contact time using the diameter/length above'
              : 'Gas rate, pressure, diameter, velocity, and contact time',
          )}
        </div>

        <div id="liquid-velocity-panel" class="embedded-calc" hidden>
          ${sectionTitle('Liquid Velocity')}
          <p class="embed-note">${
            showMilsFilm
              ? 'Uses its own Flow rate below, and Diameter / Line length from the Pipeline section. (Pipeline Volume is line fill for PPM, not a daily rate.)'
              : 'Uses Volume above as liquid flow rate.'
          }</p>
          ${
            showMilsFilm
              ? field('Flow rate', {
                  id: 'lv-rate',
                  value: 100,
                  min: '0',
                  unitOptions: [
                    { value: 'Bbls', label: 'Bbls/Day' },
                    { value: 'm3', label: 'm³/Day' },
                  ],
                  unitId: 'lv-rate-unit',
                  unitValue: 'Bbls',
                  help: 'Liquid flow rate for velocity. Separate from line fill Volume used for PPM dosage.',
                })
              : field('Diameter', {
                  id: 'lv-dia',
                  value: 12,
                  min: '0',
                  unitOptions: [
                    { value: 'in', label: 'in' },
                    { value: 'mm', label: 'mm' },
                  ],
                  unitId: 'lv-dia-unit',
                  unitValue: 'in',
                  solveKey: 'dia',
                })
          }
          ${field('Velocity', {
            id: 'lv-vel',
            value: '',
            min: '0',
            unitOptions: [
              { value: 'ft/sec', label: 'ft/sec' },
              { value: 'm/sec', label: 'm/sec' },
            ],
            unitId: 'lv-vel-unit',
            unitValue: 'ft/sec',
            solveKey: 'vel',
            solved: true,
          })}
          ${
            showMilsFilm
              ? ''
              : field('Line length', {
                  id: 'lv-len',
                  value: 5280,
                  min: '0',
                  unitOptions: [
                    { value: 'ft', label: 'ft' },
                    { value: 'm', label: 'm' },
                    { value: 'km', label: 'km' },
                    { value: 'miles', label: 'miles' },
                  ],
                  unitId: 'lv-len-unit',
                  unitValue: 'ft',
                  help: 'Pipe or line length used with velocity to compute contact (residence) time.',
                })
          }
          ${field('Contact time', {
            id: 'lv-contact',
            value: '',
            min: '0',
            unitOptions: [
              { value: 'sec', label: 'sec' },
              { value: 'min', label: 'min' },
              { value: 'hrs', label: 'hrs' },
            ],
            unitId: 'lv-contact-unit',
            unitValue: 'sec',
            solved: true,
            help: 'Time for fluid to travel the line: length ÷ velocity.',
          })}
        </div>

        <div id="gas-velocity-panel" class="embedded-calc" hidden>
          ${sectionTitle('Gas Velocity')}
          ${
            showMilsFilm
              ? `<p class="embed-note">Uses Diameter / Line length from the Pipeline section.</p>`
              : ''
          }
          ${field('Gas rate', {
            id: 'gv-rate',
            value: 500,
            min: '0',
            unitOptions: [
              { value: 'MCFD', label: 'MCFD' },
              { value: 'MMCFD', label: 'MMCFD' },
              { value: 'M3/Day', label: 'm³/Day' },
            ],
            unitId: 'gv-rate-unit',
            unitValue: 'MCFD',
            solveKey: 'rate',
          })}
          ${
            showMilsFilm
              ? ''
              : field('Diameter', {
                  id: 'gv-dia',
                  value: 8,
                  min: '0',
                  unitOptions: [
                    { value: 'in', label: 'in' },
                    { value: 'mm', label: 'mm' },
                  ],
                  unitId: 'gv-dia-unit',
                  unitValue: 'in',
                  solveKey: 'dia',
                })
          }
          ${field('Line pressure', {
            id: 'gv-psig',
            value: 105.3,
            min: '0',
            unit: 'psig',
            solveKey: 'psig',
          })}
          ${field('Temperature', {
            id: 'gv-tempF',
            value: 60,
            unit: '°F',
          })}
          ${field('Gas compressibility Z', {
            id: 'gv-z',
            value: 1,
            min: '0',
            step: '0.01',
            unit: '—',
          })}
          ${field('Velocity', {
            id: 'gv-vel',
            value: '',
            min: '0',
            unitOptions: [
              { value: 'ft/sec', label: 'ft/sec' },
              { value: 'm/sec', label: 'm/sec' },
            ],
            unitId: 'gv-vel-unit',
            unitValue: 'ft/sec',
            solveKey: 'vel',
            solved: true,
          })}
          ${
            showMilsFilm
              ? ''
              : field('Line length', {
                  id: 'gv-len',
                  value: 5280,
                  min: '0',
                  unitOptions: [
                    { value: 'ft', label: 'ft' },
                    { value: 'm', label: 'm' },
                    { value: 'km', label: 'km' },
                    { value: 'miles', label: 'miles' },
                  ],
                  unitId: 'gv-len-unit',
                  unitValue: 'ft',
                  help: 'Pipe or line length used with velocity to compute contact (residence) time.',
                })
          }
          ${field('Contact time', {
            id: 'gv-contact',
            value: '',
            min: '0',
            unitOptions: [
              { value: 'sec', label: 'sec' },
              { value: 'min', label: 'min' },
              { value: 'hrs', label: 'hrs' },
            ],
            unitId: 'gv-contact-unit',
            unitValue: 'sec',
            solved: true,
            help: 'Time for fluid to travel the line: length ÷ velocity.',
          })}
        </div>
      </form>
    `,
    true,
  )
  wireBack()
  wireFieldHelp()

  const dosageRoot = app.querySelector('#dosage-fields')!
  const milsFilmRoot = showMilsFilm
    ? app.querySelector('#mils-film-fields')
    : null
  const pipelineSharedRoot = showMilsFilm
    ? app.querySelector('#pipeline-shared-fields')
    : null
  const pipelineSharedBlock = showMilsFilm
    ? app.querySelector<HTMLElement>('#pipeline-shared-block')
    : null
  const filmMilsFreqRoot = showMilsFilm
    ? app.querySelector<HTMLElement>('#film-mils-freq-fields')
    : null
  const ppmModePanel = showMilsFilm
    ? app.querySelector<HTMLElement>('#ppm-mode-panel')
    : null
  const filmModePanel = showMilsFilm
    ? app.querySelector<HTMLElement>('#film-mode-panel')
    : null
  const dosageModeEl = showMilsFilm
    ? app.querySelector<HTMLSelectElement>('#dosage-mode')
    : null
  const liquidPanel = app.querySelector<HTMLElement>('#liquid-velocity-panel')!
  const gasPanel = app.querySelector<HTMLElement>('#gas-velocity-panel')!
  const includeLiquid = app.querySelector<HTMLInputElement>('#include-liquid')!
  const includeGas = app.querySelector<HTMLInputElement>('#include-gas')!

  const getDosageMode = (): 'ppm' | 'film' =>
    dosageModeEl?.value === 'film' ? 'film' : 'ppm'

  const computePipelineVolume = () => {
    const bblsEl = app.querySelector<HTMLInputElement>('#bbls')!
    const diaEl = app.querySelector<HTMLInputElement>('#mf-dia')!
    const lenEl = app.querySelector<HTMLInputElement>('#mf-len')!
    const volUnit = (app.querySelector('#vol-unit') as HTMLSelectElement)
      .value as VolUnit
    const diaUnit = (app.querySelector('#mf-dia-unit') as HTMLSelectElement)
      .value as DiaUnit
    const lenUnit = (app.querySelector('#mf-len-unit') as HTMLSelectElement)
      .value as LenUnit
    let bbls = displacementBbls(
      toInches(num(diaEl), diaUnit),
      toFeet(num(lenEl), lenUnit),
    )
    const includeHoldup = app.querySelector<HTMLInputElement>('#include-holdup')
    const holdupEl = app.querySelector<HTMLInputElement>('#holdup-pct')
    if (includeHoldup?.checked && holdupEl) {
      bbls *= num(holdupEl) / 100
    }
    setNum(bblsEl, fromBbls(bbls, volUnit))
  }

  const computeDosage = (solveFor: string) => {
    const ppmEl = app.querySelector<HTMLInputElement>('#ppm')!
    const bblsEl = app.querySelector<HTMLInputElement>('#bbls')!
    const rateEl = app.querySelector<HTMLInputElement>('#rate')!
    const volUnit = (app.querySelector('#vol-unit') as HTMLSelectElement)
      .value as VolUnit
    const rateUnit = (app.querySelector('#rate-unit') as HTMLSelectElement)
      .value as RateUnit
    const bblsPerDay = toBbls(num(bblsEl), volUnit)

    if (solveFor === 'rate') {
      setNum(rateEl, dosageRate(num(ppmEl), bblsPerDay, rateUnit))
    } else if (solveFor === 'ppm') {
      const gpd = rateToGalsPerDay(num(rateEl), rateUnit)
      setNum(ppmEl, dosagePpm(gpd, bblsPerDay))
    } else if (showMilsFilm) {
      // Pipeline: solving for volume uses diameter × length (already applied).
      return
    } else {
      const gpd = rateToGalsPerDay(num(rateEl), rateUnit)
      setNum(bblsEl, fromBbls(dosageBblsPerDay(gpd, num(ppmEl)), volUnit))
    }
  }

  const computeMilsFilm = (solveFor: string) => {
    const diaEl = app.querySelector<HTMLInputElement>('#mf-dia')!
    const lenEl = app.querySelector<HTMLInputElement>('#mf-len')!
    const milsEl = app.querySelector<HTMLInputElement>('#mf-mils')!
    const galsEl = app.querySelector<HTMLInputElement>('#mf-gals')!
    const freqEl = app.querySelector<HTMLInputElement>('#mf-freq')
    const unitEl = app.querySelector('#mf-gals-unit') as HTMLSelectElement
    const diaUnit = (app.querySelector('#mf-dia-unit') as HTMLSelectElement)
      .value as DiaUnit
    const lenUnit = (app.querySelector('#mf-len-unit') as HTMLSelectElement)
      .value as LenUnit
    const milsUnit = (app.querySelector('#mf-mils-unit') as HTMLSelectElement)
      .value as ThicknessUnit
    const continuous = !!app.querySelector<HTMLInputElement>(
      '#film-treat-continuous',
    )?.checked
    // Continuous: injection rate = total gallons / treatment duration (days).
    // Batch: total chemical volume in volume units (Bbls, m³, Gals, Qrts, L).
    const durationDays =
      continuous && freqEl && num(freqEl) > 0 ? num(freqEl) : 1
    const totalGallons = (): number => {
      if (continuous) {
        return (
          rateToGalsPerDay(num(galsEl), unitEl.value as RateUnit) * durationDays
        )
      }
      return toBbls(num(galsEl), unitEl.value as VolUnit) * 42
    }
    const targetMils = () => toMils(num(milsEl), milsUnit)

    if (solveFor === 'gals') {
      const diaIn = toInches(num(diaEl), diaUnit)
      const miles = toFeet(num(lenEl), lenUnit) / 5280
      const gallons = milsDosageGallons(miles, diaIn, targetMils())
      if (continuous) {
        setNum(
          galsEl,
          galsPerDayToRate(gallons / durationDays, unitEl.value as RateUnit),
        )
      } else {
        setNum(galsEl, fromBbls(gallons / 42, unitEl.value as VolUnit))
      }
    } else if (solveFor === 'mils') {
      const diaIn = toInches(num(diaEl), diaUnit)
      const miles = toFeet(num(lenEl), lenUnit) / 5280
      setNum(
        milsEl,
        fromMils(milsDosageTargetMils(totalGallons(), miles, diaIn), milsUnit),
      )
    } else if (solveFor === 'dia') {
      const miles = toFeet(num(lenEl), lenUnit) / 5280
      setNum(
        diaEl,
        fromInches(
          milsDosageDiameterIn(totalGallons(), miles, targetMils()),
          diaUnit,
        ),
      )
    } else {
      const diaIn = toInches(num(diaEl), diaUnit)
      const miles = milsDosageLengthMiles(totalGallons(), diaIn, targetMils())
      setNum(lenEl, fromFeet(miles * 5280, lenUnit))
    }
  }

  const computeLiquid = (solveFor: string) => {
    const rateId = showMilsFilm ? 'lv-rate' : 'bbls'
    const rateUnitId = showMilsFilm ? 'lv-rate-unit' : 'vol-unit'
    const rateEl = app.querySelector<HTMLInputElement>(`#${rateId}`)!
    const diaId = showMilsFilm ? 'mf-dia' : 'lv-dia'
    const diaUnitId = showMilsFilm ? 'mf-dia-unit' : 'lv-dia-unit'
    const lenId = showMilsFilm ? 'mf-len' : 'lv-len'
    const lenUnitId = showMilsFilm ? 'mf-len-unit' : 'lv-len-unit'
    const diaEl = app.querySelector<HTMLInputElement>(`#${diaId}`)!
    const velEl = app.querySelector<HTMLInputElement>('#lv-vel')!
    const lenEl = app.querySelector<HTMLInputElement>(`#${lenId}`)!
    const contactEl = app.querySelector<HTMLInputElement>('#lv-contact')!
    const volUnit = (app.querySelector(`#${rateUnitId}`) as HTMLSelectElement)
      .value as VolUnit
    const diaUnit = (app.querySelector(`#${diaUnitId}`) as HTMLSelectElement)
      .value as DiaUnit
    const velUnit = (app.querySelector('#lv-vel-unit') as HTMLSelectElement)
      .value as VelUnit
    const lenUnit = (app.querySelector(`#${lenUnitId}`) as HTMLSelectElement)
      .value as LenUnit
    const contactUnit = (
      app.querySelector('#lv-contact-unit') as HTMLSelectElement
    ).value as TimeUnit
    const bblsPerDay = toBbls(num(rateEl), volUnit)

    let fps: number
    // Shared pipeline diameter is owned by the Pipeline section; only solve velocity here.
    if (solveFor === 'vel' || showMilsFilm) {
      fps = liquidVelocityFps(bblsPerDay, toInches(num(diaEl), diaUnit))
      setNum(velEl, fromFps(fps, velUnit))
    } else {
      // Solve for diameter from volume + velocity (volume stays with dosage).
      fps = toFps(num(velEl), velUnit)
      const diaIn = liquidDiameterIn(bblsPerDay, fps)
      setNum(diaEl, fromInches(diaIn, diaUnit))
    }

    setNum(
      contactEl,
      fromSeconds(
        contactTimeSec(toFeet(num(lenEl), lenUnit), fps),
        contactUnit,
      ),
    )
  }

  const computeGas = (solveFor: string) => {
    const rateEl = app.querySelector<HTMLInputElement>('#gv-rate')!
    const diaId = showMilsFilm ? 'mf-dia' : 'gv-dia'
    const diaUnitId = showMilsFilm ? 'mf-dia-unit' : 'gv-dia-unit'
    const lenId = showMilsFilm ? 'mf-len' : 'gv-len'
    const lenUnitId = showMilsFilm ? 'mf-len-unit' : 'gv-len-unit'
    const diaEl = app.querySelector<HTMLInputElement>(`#${diaId}`)!
    const psigEl = app.querySelector<HTMLInputElement>('#gv-psig')!
    const tempFEl = app.querySelector<HTMLInputElement>('#gv-tempF')!
    const zEl = app.querySelector<HTMLInputElement>('#gv-z')!
    const velEl = app.querySelector<HTMLInputElement>('#gv-vel')!
    const lenEl = app.querySelector<HTMLInputElement>(`#${lenId}`)!
    const contactEl = app.querySelector<HTMLInputElement>('#gv-contact')!
    const rateUnit = (app.querySelector('#gv-rate-unit') as HTMLSelectElement)
      .value as GasRateUnit
    const diaUnit = (app.querySelector(`#${diaUnitId}`) as HTMLSelectElement)
      .value as DiaUnit
    const velUnit = (app.querySelector('#gv-vel-unit') as HTMLSelectElement)
      .value as VelUnit
    const lenUnit = (app.querySelector(`#${lenUnitId}`) as HTMLSelectElement)
      .value as LenUnit
    const contactUnit = (
      app.querySelector('#gv-contact-unit') as HTMLSelectElement
    ).value as TimeUnit
    const tempF = num(tempFEl)
    const z = num(zEl)

    let fps: number
    // Shared pipeline diameter is owned by the Pipeline section; do not solve dia here.
    const gasSolveFor =
      showMilsFilm && solveFor === 'dia' ? 'vel' : solveFor
    if (gasSolveFor === 'vel') {
      fps = gasVelocityFps(
        toMcfd(num(rateEl), rateUnit),
        toInches(num(diaEl), diaUnit),
        num(psigEl),
        tempF,
        z,
      )
      setNum(velEl, fromFps(fps, velUnit))
    } else if (gasSolveFor === 'rate') {
      fps = toFps(num(velEl), velUnit)
      const mcfd = gasRateMcfdFromVelocity(
        fps,
        toInches(num(diaEl), diaUnit),
        num(psigEl),
        tempF,
        z,
      )
      setNum(rateEl, fromMcfd(mcfd, rateUnit))
    } else if (gasSolveFor === 'dia') {
      fps = toFps(num(velEl), velUnit)
      const diaIn = gasDiameterIn(
        toMcfd(num(rateEl), rateUnit),
        fps,
        num(psigEl),
        tempF,
        z,
      )
      setNum(diaEl, fromInches(diaIn, diaUnit))
    } else {
      fps = toFps(num(velEl), velUnit)
      setNum(
        psigEl,
        gasPressurePsig(
          toMcfd(num(rateEl), rateUnit),
          toInches(num(diaEl), diaUnit),
          fps,
          tempF,
          z,
        ),
      )
    }

    setNum(
      contactEl,
      fromSeconds(
        contactTimeSec(toFeet(num(lenEl), lenUnit), fps),
        contactUnit,
      ),
    )
  }

  let dosageSolve = 'rate'
  let milsFilmSolve = 'gals'
  let liquidSolve = 'vel'
  let gasSolve = 'vel'

  const runAll = () => {
    if (showMilsFilm) {
      if (getDosageMode() === 'film') {
        computeMilsFilm(milsFilmSolve)
      } else {
        computePipelineVolume()
        computeDosage(dosageSolve)
      }
    } else {
      computeDosage(dosageSolve)
    }
    if (!liquidPanel.hidden) computeLiquid(liquidSolve)
    if (!gasPanel.hidden) computeGas(gasSolve)
  }

  const wireScopedSolve = (
    roots: ParentNode | ParentNode[],
    defaultSolve: string,
    setSolve: (key: string) => void,
    opts?: { include?: string[]; exclude?: string[] },
  ) => {
    let solveFor = defaultSolve
    const rootList = Array.isArray(roots) ? roots : [roots]
    const fieldWraps = (): HTMLElement[] => {
      const wraps: HTMLElement[] = []
      const seen = new Set<HTMLElement>()
      for (const root of rootList) {
        root.querySelectorAll<HTMLElement>('.field[data-field]').forEach((wrap) => {
          if (seen.has(wrap)) return
          const key = wrap.dataset.field!
          if (opts?.exclude?.includes(key)) return
          if (opts?.include && !opts.include.includes(key)) return
          if (!wrap.querySelector('.solve-check')) return
          seen.add(wrap)
          wraps.push(wrap)
        })
      }
      return wraps
    }

    const applySolveUi = () => {
      for (const wrap of fieldWraps()) {
        const check = wrap.querySelector<HTMLInputElement>('.solve-check')
        if (!check) continue
        const key = wrap.dataset.field!
        const isSolved = key === solveFor
        wrap.classList.toggle('is-solved', isSolved)
        const input = wrap.querySelector<HTMLInputElement>('input.num-input')
        if (input) {
          input.readOnly = isSolved
          if (isSolved) input.tabIndex = -1
          else input.removeAttribute('tabindex')
        }
        check.checked = isSolved
      }
      setSolve(solveFor)
    }

    for (const wrap of fieldWraps()) {
      const check = wrap.querySelector<HTMLInputElement>('.solve-check')!
      check.addEventListener('change', () => {
        if (check.checked) {
          solveFor = check.dataset.solve!
        } else if (check.dataset.solve === solveFor) {
          check.checked = true
          return
        }
        applySolveUi()
        runAll()
      })
    }

    applySolveUi()
  }

  if (showMilsFilm && milsFilmRoot && pipelineSharedRoot) {
    // Diameter / length sit inside #dosage-fields for PPM layout but belong to
    // the Film Thickness solve group, not the PPM/rate group.
    wireScopedSolve(
      dosageRoot,
      'rate',
      (k) => {
        dosageSolve = k
      },
      { exclude: ['dia', 'len'] },
    )
    // Diameter / length live in the shared Pipeline section and participate in
    // the mils solve group only while Film Thickness mode is active.
    // filmMilsFreqRoot moves between Pipeline heading and Diameter in film mode.
    wireScopedSolve(
      [
        pipelineSharedRoot,
        milsFilmRoot,
        ...(filmMilsFreqRoot ? [filmMilsFreqRoot] : []),
      ],
      'gals',
      (k) => {
        milsFilmSolve = k
      },
    )
  } else {
    wireScopedSolve(dosageRoot, 'rate', (k) => {
      dosageSolve = k
    })
  }
  wireScopedSolve(liquidPanel, 'vel', (k) => {
    liquidSolve = k
  })
  wireScopedSolve(gasPanel, 'vel', (k) => {
    gasSolve = k
  })

  const syncPanels = () => {
    liquidPanel.hidden = !includeLiquid.checked
    gasPanel.hidden = !includeGas.checked
    runAll()
  }

  includeLiquid.addEventListener('change', () => {
    if (includeLiquid.checked) includeGas.checked = false
    syncPanels()
  })
  includeGas.addEventListener('change', () => {
    if (includeGas.checked) includeLiquid.checked = false
    syncPanels()
  })

  const inputIds = [
    'ppm',
    'holdup-pct',
    'bbls',
    'rate',
    'vol-unit',
    'rate-unit',
    'mf-dia',
    'mf-len',
    'mf-mils',
    'mf-mils-unit',
    'mf-freq',
    'mf-gals',
    'mf-gals-unit',
    'mf-dia-unit',
    'mf-len-unit',
    'lv-rate',
    'lv-rate-unit',
    'lv-dia',
    'lv-vel',
    'lv-len',
    'lv-dia-unit',
    'lv-vel-unit',
    'lv-len-unit',
    'lv-contact-unit',
    'gv-rate',
    'gv-rate-unit',
    'gv-dia',
    'gv-dia-unit',
    'gv-psig',
    'gv-tempF',
    'gv-z',
    'gv-vel',
    'gv-vel-unit',
    'gv-len',
    'gv-len-unit',
    'gv-contact-unit',
  ]
  for (const id of inputIds) {
    const el = app.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`)
    el?.addEventListener('input', runAll)
    el?.addEventListener('change', runAll)
    if (el instanceof HTMLInputElement && el.classList.contains('num-input')) {
      el.addEventListener('blur', () => {
        formatNumInput(el)
        runAll()
      })
    }
  }

  if (
    showMilsFilm &&
    dosageModeEl &&
    ppmModePanel &&
    filmModePanel &&
    pipelineSharedRoot &&
    pipelineSharedBlock &&
    milsFilmRoot &&
    filmMilsFreqRoot
  ) {
    const includeHoldup = app.querySelector<HTMLInputElement>('#include-holdup')!
    const holdupField = app.querySelector<HTMLElement>('#holdup-field')!
    const holdupPct = app.querySelector<HTMLInputElement>('#holdup-pct')!
    const syncHoldup = () => {
      const on = includeHoldup.checked
      holdupField.classList.toggle('is-holdup-active', on)
      holdupPct.disabled = !on
      if (on) holdupPct.removeAttribute('tabindex')
      else holdupPct.tabIndex = -1
      runAll()
    }
    includeHoldup.addEventListener('change', syncHoldup)

    const applySharedSolveUi = (film: boolean) => {
      pipelineSharedRoot
        .querySelectorAll<HTMLElement>('.field[data-field]')
        .forEach((wrap) => {
          const toggle = wrap.querySelector<HTMLElement>('.solve-toggle')
          const check = wrap.querySelector<HTMLInputElement>('.solve-check')
          const input = wrap.querySelector<HTMLInputElement>('input.num-input')
          if (toggle) toggle.hidden = !film
          if (!film) {
            wrap.classList.remove('is-solved')
            if (input) {
              input.readOnly = false
              input.removeAttribute('tabindex')
            }
            if (check) check.checked = false
            return
          }
          const isSolved = wrap.dataset.field === milsFilmSolve
          wrap.classList.toggle('is-solved', isSolved)
          if (input) {
            input.readOnly = isSolved
            if (isSolved) input.tabIndex = -1
            else input.removeAttribute('tabindex')
          }
          if (check) check.checked = isSolved
        })
    }

    const placePipelineShared = (film: boolean) => {
      if (film) {
        // Film order: Pipeline heading → Target Thickness / Duration → Diameter / Length
        filmModePanel.insertBefore(pipelineSharedBlock, milsFilmRoot)
        pipelineSharedBlock.insertBefore(filmMilsFreqRoot, pipelineSharedRoot)
      } else {
        const volumeField = dosageRoot.querySelector<HTMLElement>(
          '[data-field="bbls"]',
        )
        if (volumeField) dosageRoot.insertBefore(pipelineSharedBlock, volumeField)
        else dosageRoot.appendChild(pipelineSharedBlock)
        const galsField = milsFilmRoot.querySelector<HTMLElement>(
          '[data-field="gals"]',
        )
        if (galsField) milsFilmRoot.insertBefore(filmMilsFreqRoot, galsField)
        else milsFilmRoot.prepend(filmMilsFreqRoot)
      }
    }

    const freqField = app.querySelector<HTMLElement>('#mf-freq')?.closest(
      '.field',
    ) as HTMLElement | null
    const galsField = app.querySelector<HTMLElement>('#mf-gals')?.closest(
      '.field',
    ) as HTMLElement | null
    const galsUnitEl = app.querySelector<HTMLSelectElement>('#mf-gals-unit')
    const setSelectOptions = (
      select: HTMLSelectElement,
      options: UnitOption[],
      preferred: string,
    ) => {
      const sorted = sortUnitOptions(options)
      const keep =
        sorted.find((o) => o.value === select.value)?.value ??
        sorted.find((o) => o.value === preferred)?.value ??
        sorted[0]?.value
      select.innerHTML = sorted
        .map(
          (o) =>
            `<option value="${o.value}"${o.value === keep ? ' selected' : ''}>${o.label}</option>`,
        )
        .join('')
    }
    const syncFilmTreatMode = () => {
      const batch = !!app.querySelector<HTMLInputElement>(
        '#film-treat-batch',
      )?.checked
      // Treatment duration applies to Continuous, not Batch.
      if (freqField) freqField.hidden = batch
      if (galsField && galsUnitEl) {
        const labelEl = galsField.querySelector('.field-label')
        const helpBody = galsField.querySelector('.field-help-body')
        const helpSummary = galsField.querySelector('.field-help summary')
        if (batch) {
          if (labelEl) labelEl.textContent = 'Volume'
          if (helpSummary)
            helpSummary.setAttribute('aria-label', 'Explain Volume')
          if (helpBody) {
            helpBody.textContent =
              'Total film volume in gallons = π × (r² − (r − t)²) × length ÷ 231, with radius r, film thickness t, and length in inches.'
          }
          setSelectOptions(galsUnitEl, filmBatchVolumeUnits, 'Gals')
        } else {
          if (labelEl) labelEl.textContent = 'Injection rate'
          if (helpSummary)
            helpSummary.setAttribute('aria-label', 'Explain Injection rate')
          if (helpBody) {
            helpBody.textContent =
              'Film volume in gallons = π × (r² − (r − t)²) × length ÷ 231, with radius r, film thickness t, and length in inches, divided by treatment duration.'
          }
          setSelectOptions(galsUnitEl, injectionRateUnits, 'Gals/Day')
        }
      }
      runAll()
    }
    app
      .querySelectorAll<HTMLInputElement>('input[name="film-treat-mode"]')
      .forEach((el) => el.addEventListener('change', syncFilmTreatMode))

    const syncDosageMode = () => {
      const film = getDosageMode() === 'film'
      ppmModePanel.hidden = film
      filmModePanel.hidden = !film
      placePipelineShared(film)
      applySharedSolveUi(film)
      if (film) syncFilmTreatMode()
      else runAll()
    }
    dosageModeEl.addEventListener('change', syncDosageMode)
    syncHoldup()
    syncDosageMode()
  } else {
    runAll()
  }
}

function displacementFormHtml(
  idPrefix = '',
  defaults: {
    diameter?: number
    length?: number
    endCap?: EndCapType
  } = {},
): string {
  const id = (name: string) => `${idPrefix}${name}`
  const diameter = defaults.diameter ?? 12
  const length = defaults.length ?? 5280
  const endCap = defaults.endCap ?? 'flat'
  const endCapSelected = (value: EndCapType) =>
    value === endCap ? ' selected' : ''
  return `
    ${field('Diameter', {
      id: id('dia'),
      value: diameter,
      min: '0',
      unitOptions: [
        { value: 'in', label: 'in' },
        { value: 'mm', label: 'mm' },
      ],
      unitId: id('dia-unit'),
      unitValue: 'in',
      solveKey: 'dia',
      help: 'Inside diameter of the line or vessel. End-cap volumes are computed from this diameter alone.',
    })}
    <div class="field" data-field="end-cap">
      <div class="field-header">
        <span class="field-label-row">
          <span class="field-label">End caps</span>
          ${helpLink(
            'End caps',
            'Cylinder end caps on both ends. Flat adds no volume. Hemispherical = πD³/12 each, elliptical 2:1 = πD³/24 each, ASME F&D torispherical uses dish radius = D and knuckle = 0.06D. Straight length stays tangent-line to tangent-line.',
          )}
        </span>
      </div>
      <span class="field-controls">
        <select id="${id('end-cap')}" aria-label="End caps">
          <option value="flat"${endCapSelected('flat')}>Flat</option>
          <option value="hemispherical"${endCapSelected('hemispherical')}>Hemispherical</option>
          <option value="elliptical"${endCapSelected('elliptical')}>Elliptical (2:1)</option>
          <option value="torispherical"${endCapSelected('torispherical')}>Torispherical (ASME F&amp;D)</option>
        </select>
      </span>
    </div>
    ${field('Length', {
      id: id('len'),
      value: length,
      min: '0',
      unitOptions: [
        { value: 'ft', label: 'ft' },
        { value: 'km', label: 'km' },
        { value: 'miles', label: 'miles' },
      ],
      unitId: id('len-unit'),
      unitValue: 'ft',
      solveKey: 'len',
      help: 'Straight cylindrical length (tangent line to tangent line). End-cap dish depth is not included here.',
    })}
    ${field('Displacement volume', {
      id: id('vol'),
      value: '',
      min: '0',
      unitOptions: [
        { value: 'Bbls', label: 'Bbls' },
        { value: 'Gals', label: 'Gals' },
        { value: 'm3', label: 'm³' },
      ],
      unitId: id('vol-unit'),
      unitValue: 'Bbls',
      solveKey: 'vol',
      solved: true,
      help: 'Cylinder volume plus both end caps when a head type is selected.',
    })}
  `
}

function wireDisplacementCalc(idPrefix = '', root: ParentNode = app): void {
  const id = (name: string) => `${idPrefix}${name}`
  wireSolveForm(
    'vol',
    [
      id('dia'),
      id('len'),
      id('vol'),
      id('end-cap'),
      id('dia-unit'),
      id('len-unit'),
      id('vol-unit'),
    ],
    (solveFor) => {
      const diaEl = app.querySelector<HTMLInputElement>(`#${id('dia')}`)!
      const lenEl = app.querySelector<HTMLInputElement>(`#${id('len')}`)!
      const volEl = app.querySelector<HTMLInputElement>(`#${id('vol')}`)!
      const endCap = (app.querySelector(`#${id('end-cap')}`) as HTMLSelectElement)
        .value as EndCapType
      const diaUnit = (app.querySelector(`#${id('dia-unit')}`) as HTMLSelectElement)
        .value as DiaUnit
      const lenUnit = (app.querySelector(`#${id('len-unit')}`) as HTMLSelectElement)
        .value as LenUnit
      const volUnit = (app.querySelector(`#${id('vol-unit')}`) as HTMLSelectElement)
        .value as VolUnit

      if (solveFor === 'vol') {
        const bbls = displacementWithEndCapsBbls(
          toInches(num(diaEl), diaUnit),
          toFeet(num(lenEl), lenUnit),
          endCap,
        )
        setNum(volEl, fromBbls(bbls, volUnit))
      } else if (solveFor === 'dia') {
        const diaIn = displacementDiameterInWithEndCaps(
          toBbls(num(volEl), volUnit),
          toFeet(num(lenEl), lenUnit),
          endCap,
        )
        setNum(diaEl, fromInches(diaIn, diaUnit))
      } else {
        const lenFt = displacementLengthFtWithEndCaps(
          toBbls(num(volEl), volUnit),
          toInches(num(diaEl), diaUnit),
          endCap,
        )
        setNum(lenEl, fromFeet(lenFt, lenUnit))
      }
    },
    root,
  )
}

function renderDisplacement(): void {
  app.innerHTML = shell(
    'Volume Displacement',
    `
      <form class="calc-form" id="form">
        ${displacementFormHtml()}
      </form>
    `,
    true,
  )
  wireBack()
  wireFieldHelp()
  wireDisplacementCalc()
}

function renderLiquidVelocity(): void {
  app.innerHTML = shell(
    'Liquid Velocity',
    `
      <form class="calc-form" id="form">
        ${field('Flow rate', {
          id: 'rate',
          value: 500000,
          min: '0',
          unitOptions: [
            { value: 'Bbls', label: 'Bbls/Day' },
            { value: 'm3', label: 'm³/Day' },
          ],
          unitId: 'rate-unit',
          unitValue: 'Bbls',
          solveKey: 'rate',
        })}
        ${field('Diameter', {
          id: 'dia',
          value: 12,
          min: '0',
          unitOptions: [
            { value: 'in', label: 'in' },
            { value: 'mm', label: 'mm' },
          ],
          unitId: 'dia-unit',
          unitValue: 'in',
          solveKey: 'dia',
        })}
        ${field('Velocity', {
          id: 'vel',
          value: '',
          min: '0',
          unitOptions: [
            { value: 'ft/sec', label: 'ft/sec' },
            { value: 'm/sec', label: 'm/sec' },
          ],
          unitId: 'vel-unit',
          unitValue: 'ft/sec',
          solveKey: 'vel',
          solved: true,
        })}
        ${field('Line length', {
          id: 'len',
          value: 5280,
          min: '0',
          unitOptions: [
            { value: 'ft', label: 'ft' },
            { value: 'm', label: 'm' },
            { value: 'km', label: 'km' },
            { value: 'miles', label: 'miles' },
          ],
          unitId: 'len-unit',
          unitValue: 'ft',
          help: 'Pipe or line length used with velocity to compute contact (residence) time.',
        })}
        ${field('Contact time', {
          id: 'contact',
          value: '',
          min: '0',
          unitOptions: [
            { value: 'sec', label: 'sec' },
            { value: 'min', label: 'min' },
            { value: 'hrs', label: 'hrs' },
          ],
          unitId: 'contact-unit',
          unitValue: 'sec',
          solved: true,
          help: 'Time for fluid to travel the line: length ÷ velocity.',
        })}
      </form>
    `,
    true,
  )
  wireBack()
  wireSolveForm(
    'vel',
    [
      'rate',
      'dia',
      'vel',
      'len',
      'rate-unit',
      'dia-unit',
      'vel-unit',
      'len-unit',
      'contact-unit',
    ],
    (solveFor) => {
      const rateEl = app.querySelector<HTMLInputElement>('#rate')!
      const diaEl = app.querySelector<HTMLInputElement>('#dia')!
      const velEl = app.querySelector<HTMLInputElement>('#vel')!
      const lenEl = app.querySelector<HTMLInputElement>('#len')!
      const contactEl = app.querySelector<HTMLInputElement>('#contact')!
      const rateUnit = (app.querySelector('#rate-unit') as HTMLSelectElement)
        .value as VolUnit
      const diaUnit = (app.querySelector('#dia-unit') as HTMLSelectElement)
        .value as DiaUnit
      const velUnit = (app.querySelector('#vel-unit') as HTMLSelectElement)
        .value as VelUnit
      const lenUnit = (app.querySelector('#len-unit') as HTMLSelectElement)
        .value as LenUnit
      const contactUnit = (
        app.querySelector('#contact-unit') as HTMLSelectElement
      ).value as TimeUnit
      const bblsPerDay = toBbls(num(rateEl), rateUnit)

      let fps: number
      if (solveFor === 'vel') {
        fps = liquidVelocityFps(
          bblsPerDay,
          toInches(num(diaEl), diaUnit),
        )
        setNum(velEl, fromFps(fps, velUnit))
      } else if (solveFor === 'rate') {
        fps = toFps(num(velEl), velUnit)
        const bpd = liquidRateBblsPerDay(
          fps,
          toInches(num(diaEl), diaUnit),
        )
        setNum(rateEl, fromBbls(bpd, rateUnit))
      } else {
        fps = toFps(num(velEl), velUnit)
        const diaIn = liquidDiameterIn(bblsPerDay, fps)
        setNum(diaEl, fromInches(diaIn, diaUnit))
      }

      setNum(
        contactEl,
        fromSeconds(
          contactTimeSec(toFeet(num(lenEl), lenUnit), fps),
          contactUnit,
        ),
      )
    },
  )
}

function renderGasVelocity(): void {
  app.innerHTML = shell(
    'Gas Velocity',
    `
      <form class="calc-form" id="form">
        ${field('Gas rate', {
          id: 'rate',
          value: 500,
          min: '0',
          unitOptions: [
            { value: 'MCFD', label: 'MCFD' },
            { value: 'MMCFD', label: 'MMCFD' },
            { value: 'M3/Day', label: 'm³/Day' },
          ],
          unitId: 'rate-unit',
          unitValue: 'MCFD',
          solveKey: 'rate',
        })}
        ${field('Diameter', {
          id: 'dia',
          value: 8,
          min: '0',
          unitOptions: [
            { value: 'in', label: 'in' },
            { value: 'mm', label: 'mm' },
          ],
          unitId: 'dia-unit',
          unitValue: 'in',
          solveKey: 'dia',
        })}
        ${field('Line pressure', {
          id: 'psig',
          value: 105.3,
          min: '0',
          unit: 'psig',
          solveKey: 'psig',
        })}
        ${field('Temperature', {
          id: 'tempF',
          value: 60,
          unit: '°F',
        })}
        ${field('Gas compressibility Z', {
          id: 'z',
          value: 1,
          min: '0',
          step: '0.01',
          unit: '—',
        })}
        ${field('Velocity', {
          id: 'vel',
          value: '',
          min: '0',
          unitOptions: [
            { value: 'ft/sec', label: 'ft/sec' },
            { value: 'm/sec', label: 'm/sec' },
          ],
          unitId: 'vel-unit',
          unitValue: 'ft/sec',
          solveKey: 'vel',
          solved: true,
        })}
        ${field('Line length', {
          id: 'len',
          value: 5280,
          min: '0',
          unitOptions: [
            { value: 'ft', label: 'ft' },
            { value: 'm', label: 'm' },
            { value: 'km', label: 'km' },
            { value: 'miles', label: 'miles' },
          ],
          unitId: 'len-unit',
          unitValue: 'ft',
          help: 'Pipe or line length used with velocity to compute contact (residence) time.',
        })}
        ${field('Contact time', {
          id: 'contact',
          value: '',
          min: '0',
          unitOptions: [
            { value: 'sec', label: 'sec' },
            { value: 'min', label: 'min' },
            { value: 'hrs', label: 'hrs' },
          ],
          unitId: 'contact-unit',
          unitValue: 'sec',
          solved: true,
          help: 'Time for fluid to travel the line: length ÷ velocity.',
        })}
      </form>
    `,
    true,
  )
  wireBack()
  wireSolveForm(
    'vel',
    [
      'rate',
      'rate-unit',
      'dia',
      'dia-unit',
      'psig',
      'tempF',
      'z',
      'vel',
      'vel-unit',
      'len',
      'len-unit',
      'contact-unit',
    ],
    (solveFor) => {
      const rateEl = app.querySelector<HTMLInputElement>('#rate')!
      const diaEl = app.querySelector<HTMLInputElement>('#dia')!
      const psigEl = app.querySelector<HTMLInputElement>('#psig')!
      const tempFEl = app.querySelector<HTMLInputElement>('#tempF')!
      const zEl = app.querySelector<HTMLInputElement>('#z')!
      const velEl = app.querySelector<HTMLInputElement>('#vel')!
      const lenEl = app.querySelector<HTMLInputElement>('#len')!
      const contactEl = app.querySelector<HTMLInputElement>('#contact')!
      const rateUnit = (app.querySelector('#rate-unit') as HTMLSelectElement)
        .value as GasRateUnit
      const diaUnit = (app.querySelector('#dia-unit') as HTMLSelectElement)
        .value as DiaUnit
      const velUnit = (app.querySelector('#vel-unit') as HTMLSelectElement)
        .value as VelUnit
      const lenUnit = (app.querySelector('#len-unit') as HTMLSelectElement)
        .value as LenUnit
      const contactUnit = (
        app.querySelector('#contact-unit') as HTMLSelectElement
      ).value as TimeUnit
      const tempF = num(tempFEl)
      const z = num(zEl)

      let fps: number
      if (solveFor === 'vel') {
        fps = gasVelocityFps(
          toMcfd(num(rateEl), rateUnit),
          toInches(num(diaEl), diaUnit),
          num(psigEl),
          tempF,
          z,
        )
        setNum(velEl, fromFps(fps, velUnit))
      } else if (solveFor === 'rate') {
        fps = toFps(num(velEl), velUnit)
        const mcfd = gasRateMcfdFromVelocity(
          fps,
          toInches(num(diaEl), diaUnit),
          num(psigEl),
          tempF,
          z,
        )
        setNum(rateEl, fromMcfd(mcfd, rateUnit))
      } else if (solveFor === 'dia') {
        fps = toFps(num(velEl), velUnit)
        const diaIn = gasDiameterIn(
          toMcfd(num(rateEl), rateUnit),
          fps,
          num(psigEl),
          tempF,
          z,
        )
        setNum(diaEl, fromInches(diaIn, diaUnit))
      } else {
        fps = toFps(num(velEl), velUnit)
        setNum(
          psigEl,
          gasPressurePsig(
            toMcfd(num(rateEl), rateUnit),
            toInches(num(diaEl), diaUnit),
            fps,
            tempF,
            z,
          ),
        )
      }

      setNum(
        contactEl,
        fromSeconds(
          contactTimeSec(toFeet(num(lenEl), lenUnit), fps),
          contactUnit,
        ),
      )
    },
  )
}

function renderIonLbs(): void {
  app.innerHTML = shell(
    'mg/L to Lbs/Day',
    `
      <form class="calc-form" id="form">
        ${field('Ion concentration', {
          id: 'mgL',
          value: 40,
          min: '0',
          unit: 'mg/L',
          solveKey: 'mgL',
        })}
        ${field('Volume', {
          id: 'vol',
          value: 2000,
          min: '0',
          unitOptions: [
            { value: 'Bbls', label: 'Bbls/Day' },
            { value: 'm3', label: 'm³/Day' },
          ],
          unitId: 'vol-unit',
          unitValue: 'Bbls',
          solveKey: 'vol',
        })}
        ${field('Ion mass rate', {
          id: 'lbs',
          value: '',
          min: '0',
          unit: 'Lbs/Day',
          solveKey: 'lbs',
          solved: true,
        })}
      </form>
    `,
    true,
  )
  wireBack()
  wireSolveForm('lbs', ['mgL', 'vol', 'lbs', 'vol-unit'], (solveFor) => {
    const mgLEl = app.querySelector<HTMLInputElement>('#mgL')!
    const volEl = app.querySelector<HTMLInputElement>('#vol')!
    const lbsEl = app.querySelector<HTMLInputElement>('#lbs')!
    const volUnit = (app.querySelector('#vol-unit') as HTMLSelectElement)
      .value as VolUnit
    const bblsPerDay = toBbls(num(volEl), volUnit)

    if (solveFor === 'lbs') {
      setNum(lbsEl, ionLbsPerDay(num(mgLEl), bblsPerDay))
    } else if (solveFor === 'mgL') {
      setNum(mgLEl, ionMgLFromLbs(num(lbsEl), bblsPerDay))
    } else {
      setNum(volEl, fromBbls(ionVolumeFromLbs(num(lbsEl), num(mgLEl)), volUnit))
    }
  })
}

/** Live recalculation for forward-only (no solve-for) forms. */
function wireLiveForm(inputIds: string[], compute: () => void): void {
  for (const id of inputIds) {
    const el = app.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`)
    el?.addEventListener('input', compute)
    el?.addEventListener('change', compute)
    if (el instanceof HTMLInputElement && el.classList.contains('num-input')) {
      el.addEventListener('blur', () => {
        formatNumInput(el)
        compute()
      })
    }
  }
  compute()
}

function renderScavengerEfficiency(): void {
  app.innerHTML = shell(
    'Scavenger Efficiency',
    `
      <form class="calc-form" id="form">
        <div id="scavenger-panel">
          ${field('H₂S concentration', {
            id: 'h2s',
            value: 160,
            min: '0',
            unit: 'ppm',
            solveKey: 'h2s',
          })}
          ${field('Gas rate', {
            id: 'gas',
            value: 2500,
            min: '0',
            unitOptions: [
              { value: 'MCFD', label: 'MCFD' },
              { value: 'MMCFD', label: 'MMCFD' },
              { value: 'M3/Day', label: 'm³/Day' },
            ],
            unitId: 'gas-unit',
            unitValue: 'MCFD',
            solveKey: 'gas',
          })}
          ${field('Scavenger density', {
            id: 'density',
            value: 8.5,
            min: '0',
            step: '0.01',
            unit: 'lb/gal',
          })}
          ${field('Scavenger activity', {
            id: 'activity',
            value: 40,
            min: '0',
            unit: '%',
          })}
          ${field('Injection rate', {
            id: 'inject',
            value: 50,
            min: '0',
            unitOptions: [
              { value: 'Gals/Day', label: 'Gals/Day' },
              { value: 'Gals/Hr', label: 'Gals/Hr' },
              { value: 'Gals/Min', label: 'Gals/Min' },
              { value: 'Qrts/Day', label: 'Qrts/Day' },
              { value: 'Qrts/Hr', label: 'Qrts/Hr' },
              { value: 'L/Day', label: 'L/Day' },
              { value: 'L/Hr', label: 'L/Hr' },
            ],
            unitId: 'inject-unit',
            unitValue: 'Gals/Day',
            solveKey: 'inject',
          })}
          ${field('Scavenger efficiency', {
            id: 'efficiency',
            value: '',
            min: '0',
            unit: '%',
            solveKey: 'efficiency',
            solved: true,
          })}
        </div>
        ${sectionTitle('Volume Displacement')}
        <div id="scavenger-displacement-panel" class="embedded-calc">
          ${displacementFormHtml('se-', {
            diameter: 48,
            length: 20,
            endCap: 'torispherical',
          })}
        </div>
      </form>
    `,
    true,
  )
  wireBack()
  wireFieldHelp()
  const scavengerPanel = app.querySelector('#scavenger-panel')!
  const displacementPanel = app.querySelector('#scavenger-displacement-panel')!
  wireSolveForm(
    'efficiency',
    [
      'h2s',
      'gas',
      'gas-unit',
      'density',
      'activity',
      'inject',
      'inject-unit',
      'efficiency',
    ],
    (solveFor) => {
      const h2sEl = app.querySelector<HTMLInputElement>('#h2s')!
      const gasEl = app.querySelector<HTMLInputElement>('#gas')!
      const density = num(app.querySelector<HTMLInputElement>('#density')!)
      const activity = num(app.querySelector<HTMLInputElement>('#activity')!)
      const injectEl = app.querySelector<HTMLInputElement>('#inject')!
      const efficiencyEl = app.querySelector<HTMLInputElement>('#efficiency')!
      const gasUnit = (app.querySelector('#gas-unit') as HTMLSelectElement)
        .value as GasRateUnit
      const injectUnit = (app.querySelector('#inject-unit') as HTMLSelectElement)
        .value as RateUnit

      const clearSolved = () => {
        if (solveFor === 'efficiency') efficiencyEl.value = ''
        else if (solveFor === 'inject') injectEl.value = ''
        else if (solveFor === 'gas') gasEl.value = ''
        else h2sEl.value = ''
      }

      try {
        if (solveFor === 'efficiency') {
          const mcfd = toMcfd(num(gasEl), gasUnit)
          const galDay = rateToGalsPerDay(num(injectEl), injectUnit)
          setNum(
            efficiencyEl,
            scavengerEfficiency(num(h2sEl), mcfd, density, activity, galDay),
          )
        } else if (solveFor === 'inject') {
          const mcfd = toMcfd(num(gasEl), gasUnit)
          const galDay = scavengerInjectionRate(
            num(h2sEl),
            mcfd,
            density,
            activity,
            num(efficiencyEl),
          )
          setNum(injectEl, galsPerDayToRate(galDay, injectUnit))
        } else if (solveFor === 'gas') {
          const galDay = rateToGalsPerDay(num(injectEl), injectUnit)
          const mcfd = scavengerGasRateMcfd(
            num(h2sEl),
            density,
            activity,
            galDay,
            num(efficiencyEl),
          )
          setNum(gasEl, fromMcfd(mcfd, gasUnit))
        } else {
          const mcfd = toMcfd(num(gasEl), gasUnit)
          const galDay = rateToGalsPerDay(num(injectEl), injectUnit)
          setNum(
            h2sEl,
            scavengerH2sPpm(mcfd, density, activity, galDay, num(efficiencyEl)),
          )
        }
      } catch {
        clearSolved()
      }
    },
    scavengerPanel,
  )
  wireDisplacementCalc('se-', displacementPanel)
}

function renderTankVolume(): void {
  app.innerHTML = shell(
    'Tank Volume',
    `
      <form class="calc-form" id="form">
        ${field('Density', {
          id: 'density',
          value: 1,
          min: '0',
          step: '0.01',
          unitOptions: [
            { value: 'gm/mL', label: 'gm/mL' },
            { value: 'lbs/gal', label: 'lbs/gal' },
            { value: 'lbs/cuft', label: 'lbs/cuft' },
          ],
          unitId: 'density-unit',
          unitValue: 'gm/mL',
          solveKey: 'density',
        })}
        <div class="field" data-field="orientation">
          <div class="field-header">
            <span class="field-label-row">
              <span class="field-label">Cylinder orientation</span>
              ${helpLink(
                'Cylinder orientation',
                'Vertical: volume from diameter and liquid height. Horizontal: volume from diameter, cylinder length, and liquid fill height (partial circle cross-section).',
              )}
            </span>
          </div>
          <span class="field-controls">
            <select id="orientation" aria-label="Cylinder orientation">
              <option value="vertical" selected>Vertical</option>
              <option value="horizontal">Horizontal</option>
            </select>
          </span>
        </div>
        <div class="field" data-field="end-cap">
          <div class="field-header">
            <span class="field-label-row">
              <span class="field-label">End caps</span>
              ${helpLink(
                'End caps',
                'Cylinder end caps on both ends. Flat adds no volume. Hemispherical = πD³/12 each, elliptical 2:1 = πD³/24 each, ASME F&D torispherical uses dish radius = D and knuckle = 0.06D. Straight length stays tangent-line to tangent-line.',
              )}
            </span>
          </div>
          <span class="field-controls">
            <select id="end-cap" aria-label="End caps">
              <option value="flat" selected>Flat</option>
              <option value="hemispherical">Hemispherical</option>
              <option value="elliptical">Elliptical (2:1)</option>
              <option value="torispherical">Torispherical (ASME F&amp;D)</option>
            </select>
          </span>
        </div>
        ${field('Diameter', {
          id: 'dia',
          value: 12,
          min: '0',
          unitOptions: [
            { value: 'in', label: 'in' },
            { value: 'ft', label: 'ft' },
            { value: 'mm', label: 'mm' },
            { value: 'm', label: 'm' },
          ],
          unitId: 'dia-unit',
          unitValue: 'in',
          help: 'Inside diameter of the cylinder (tank or vessel). End-cap volumes are computed from this diameter alone.',
        })}
        ${field('Cylinder length', {
          id: 'len',
          value: 20,
          min: '0',
          unitOptions: [
            { value: 'ft', label: 'ft' },
            { value: 'in', label: 'in' },
            { value: 'm', label: 'm' },
          ],
          unitId: 'len-unit',
          unitValue: 'ft',
          help: 'Straight cylindrical length (tangent line to tangent line). Required for horizontal tanks and for vertical tanks with dished heads. End-cap dish depth is not included here.',
        })}
        ${field('Liquid height', {
          id: 'height',
          value: 20,
          min: '0',
          unitOptions: [
            { value: 'ft', label: 'ft' },
            { value: 'in', label: 'in' },
            { value: 'm', label: 'm' },
          ],
          unitId: 'height-unit',
          unitValue: 'in',
          solveKey: 'height',
          help: 'Liquid fill height from the tank bottom. Pressure is taken at the valve: head = liquid height − valve offset (e.g. 20 in − 2 in → 18 in of fluid). For horizontal cylinders, you cannot enter a height greater than diameter − valve offset. For vertical tanks with dished heads, height includes the heads and is capped at shell length + both head depths − valve offset. Check Solve to find height from volume (pressure updates with height) or from pressure and density (volume updates with height). When solving for volume or pressure, height stays linked with the other fields.',
        })}
        ${field('Valve offset', {
          id: 'offset',
          value: 2,
          min: '0',
          unitOptions: [
            { value: 'in', label: 'in' },
            { value: 'ft', label: 'ft' },
            { value: 'm', label: 'm' },
          ],
          unitId: 'offset-unit',
          unitValue: 'in',
          help: 'Height of the outlet valve above the tank bottom. Pressure uses only the fluid above this point. Volume subtracts the dead space below the valve. Leave 0 if the valve is at the bottom.',
        })}
        ${field('Volume', {
          id: 'vol',
          value: '',
          min: '0',
          unitOptions: [
            { value: 'Gals', label: 'Gal' },
            { value: 'Bbls', label: 'Bbls' },
            { value: 'L', label: 'L' },
            { value: 'm3', label: 'm³' },
          ],
          unitId: 'vol-unit',
          unitValue: 'Gals',
          solveKey: 'vol',
          help: 'Liquid volume above the valve. Vertical uses the cylindrical shell and both end caps when a head type is selected. Horizontal uses the partial-circle fill formula and adds both end caps when the cylinder cross-section is full. A valve offset subtracts the dead volume below the outlet. Check Solve to find volume from pressure (liquid height updates too) or from liquid height (pressure updates too). Enter volume and solve for liquid height to work the other way — pressure follows the solved height.',
        })}
        ${field('Pressure', {
          id: 'pressure',
          value: '',
          min: '0',
          unitOptions: [
            { value: 'psi', label: 'psi' },
            { value: 'kPa', label: 'kPa' },
            { value: 'mbar', label: 'mbar' },
          ],
          unitId: 'pressure-unit',
          unitValue: 'psi',
          solveKey: 'pressure',
          solved: true,
          help: 'Hydrostatic pressure of the fluid above the valve (P = ρ × head / 144). With 20 in of liquid and a 2 in offset, pressure is based on 18 in of fluid, not 20 in. Solving for pressure from liquid height also updates volume. When Solve is on Volume or Liquid height, enter pressure to update the other linked fields (height and volume).',
        })}
        ${field('Level height above valve', {
          id: 'head',
          value: '',
          unitOptions: [
            { value: 'in', label: 'in' },
            { value: 'ft', label: 'ft' },
            { value: 'm', label: 'm' },
          ],
          unitId: 'head-unit',
          unitValue: 'in',
          solved: true,
          help: 'Liquid height minus valve offset — the fluid column used for hydrostatic pressure. Example: 20 in of liquid and a 2 in valve offset → 18 in of head.',
        })}
        <div class="calc-actions">
          <button type="button" class="action-btn" id="volume-table-btn">
            Volume table
          </button>
          <p class="action-hint" id="volume-table-hint"></p>
        </div>
        <div class="volume-table-wrap" id="volume-table-wrap" hidden>
          <div class="volume-table-header">
            <h2 class="volume-table-title" id="volume-table-title">Volume table</h2>
            <span class="volume-table-actions">
              <button type="button" class="action-btn action-btn-quiet" id="volume-table-export" disabled>
                Export Excel
              </button>
              <button type="button" class="action-btn action-btn-quiet" id="volume-table-hide">
                Hide
              </button>
            </span>
          </div>
          <div class="volume-table-scroll" id="volume-table-scroll"></div>
        </div>
      </form>
    `,
    true,
  )
  wireBack()
  wireFieldHelp()

  const lenField = app.querySelector<HTMLElement>('.field[data-field="len"]')!
  const orientationEl = app.querySelector<HTMLSelectElement>('#orientation')!
  const endCapEl = app.querySelector<HTMLSelectElement>('#end-cap')!
  const volumeTableBtn = app.querySelector<HTMLButtonElement>('#volume-table-btn')!
  const volumeTableHide = app.querySelector<HTMLButtonElement>('#volume-table-hide')!
  const volumeTableExport = app.querySelector<HTMLButtonElement>('#volume-table-export')!
  const volumeTableWrap = app.querySelector<HTMLElement>('#volume-table-wrap')!
  const volumeTableScroll = app.querySelector<HTMLElement>('#volume-table-scroll')!
  const volumeTableTitle = app.querySelector<HTMLElement>('#volume-table-title')!
  const volumeTableHint = app.querySelector<HTMLElement>('#volume-table-hint')!
  let volumeTableVisible = false
  let volumeTableRows: { height: number; volume: number }[] = []
  let volumeTableHeightLabel = ''
  let volumeTableVolumeLabel = ''

  const volUnitLabel = (unit: VolUnit): string => {
    if (unit === 'm3') return 'm³'
    if (unit === 'Gals') return 'Gal'
    if (unit === 'Qrts') return 'Qrts'
    return unit
  }

  const endCapLabel = (endCap: EndCapType): string => {
    switch (endCap) {
      case 'hemispherical':
        return 'hemispherical'
      case 'elliptical':
        return 'elliptical'
      case 'torispherical':
        return 'torispherical'
      default:
        return 'flat'
    }
  }

  const updateVolumeTableChrome = () => {
    const orientation = orientationEl.value as CylinderOrientation
    const endCap = endCapEl.value as EndCapType
    const orientationLabel =
      orientation === 'horizontal' ? 'Horizontal' : 'Vertical'
    volumeTableTitle.textContent = `${orientationLabel} volume table`
    const endNote =
      endCap === 'flat' ? 'flat ends' : `${endCapLabel(endCap)} ends`
    volumeTableHint.textContent =
      `${orientationLabel} tank (${endNote}): builds from your calculator selections — volume above the valve at each unit of the height UOM from empty through the entered liquid height (capped at full tank height when geometry limits it). Opening the table does not change Cylinder orientation.`
  }

  const renderVolumeTable = () => {
    if (!volumeTableVisible) return

    updateVolumeTableChrome()

    const diaEl = app.querySelector<HTMLInputElement>('#dia')!
    const lenEl = app.querySelector<HTMLInputElement>('#len')!
    const heightEl = app.querySelector<HTMLInputElement>('#height')!
    const offsetEl = app.querySelector<HTMLInputElement>('#offset')!
    const diaUnit = (app.querySelector('#dia-unit') as HTMLSelectElement)
      .value as DiaUnit
    const heightUnit = (
      app.querySelector('#height-unit') as HTMLSelectElement
    ).value as HeightUnit
    const offsetUnit = (
      app.querySelector('#offset-unit') as HTMLSelectElement
    ).value as HeightUnit
    const volUnit = (app.querySelector('#vol-unit') as HTMLSelectElement)
      .value as VolUnit
    const orientation = orientationEl.value as CylinderOrientation
    const endCap = endCapEl.value as EndCapType
    const diaIn = toInches(num(diaEl), diaUnit)
    const lengthFt = toHeightFeet(num(lenEl), (
      app.querySelector('#len-unit') as HTMLSelectElement
    ).value as HeightUnit)
    const liquidHeightFt = toHeightFeet(num(heightEl), heightUnit)
    const offsetRaw = num(offsetEl)
    const offsetFt =
      Number.isFinite(offsetRaw) && offsetRaw > 0
        ? toHeightFeet(offsetRaw, offsetUnit)
        : 0

    const rows = tankVolumeTable(
      orientation,
      diaIn,
      lengthFt,
      endCap,
      diaUnit,
      heightUnit,
      volUnit,
      offsetFt,
      liquidHeightFt,
    )
    volumeTableRows = rows
    volumeTableHeightLabel = `Liquid height (${heightUnit})`
    volumeTableVolumeLabel = `Volume (${volUnitLabel(volUnit)})`
    volumeTableExport.disabled = rows.length === 0

    if (rows.length === 0) {
      const needsLength =
        orientation === 'horizontal' || endCap !== 'flat'
      const emptyMsg = needsLength
        ? 'Enter a positive diameter, cylinder length, and liquid height to build the table.'
        : 'Enter a positive diameter and liquid height to build the table.'
      volumeTableScroll.innerHTML = `<p class="volume-table-empty">${emptyMsg}</p>`
      return
    }

    const body = rows
      .map(
        (row) => `
        <tr>
          <td>${formatResult(row.height, 4)}</td>
          <td>${formatResult(row.volume, 4)}</td>
        </tr>`,
      )
      .join('')

    const offsetNote =
      offsetFt > 0
        ? ` · volume above ${formatResult(fromHeightFeet(offsetFt, heightUnit), 4)} ${heightUnit} valve offset`
        : ''
    const tableTopHeight = rows[rows.length - 1]?.height
    const heightNote = Number.isFinite(tableTopHeight)
      ? `through ${formatResult(tableTopHeight, 4)} ${heightUnit} liquid height`
      : `through entered liquid height`
    const orientationNote =
      orientation === 'horizontal' ? 'Horizontal' : 'Vertical'
    const capsNote = ` · ${endCapLabel(endCap)} ends`

    volumeTableScroll.innerHTML = `
      <table class="volume-table">
        <caption>
          ${orientationNote}${capsNote} · ${heightNote} · Per ${heightUnit} · ${rows.length} levels${offsetNote}
        </caption>
        <thead>
          <tr>
            <th scope="col">${volumeTableHeightLabel}</th>
            <th scope="col">${volumeTableVolumeLabel}</th>
          </tr>
        </thead>
        <tbody>${body}</tbody>
      </table>
    `
  }

  const showVolumeTable = () => {
    // Keep the calculator's Cylinder orientation / end-cap selections as-is.
    // The table is built from those selections plus Liquid height.
    volumeTableVisible = true
    volumeTableWrap.hidden = false
    renderVolumeTable()
    volumeTableWrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  const hideVolumeTable = () => {
    volumeTableVisible = false
    volumeTableWrap.hidden = true
    volumeTableScroll.innerHTML = ''
    volumeTableRows = []
    volumeTableExport.disabled = true
  }

  const escapeXml = (value: string): string =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')

  const exportVolumeTableExcel = () => {
    if (volumeTableRows.length === 0) return

    const cell = (value: string, type: 'String' | 'Number') =>
      `<Cell><Data ss:Type="${type}">${escapeXml(value)}</Data></Cell>`

    const headerRow = `<Row>${cell(volumeTableHeightLabel, 'String')}${cell(volumeTableVolumeLabel, 'String')}</Row>`
    const dataRows = volumeTableRows
      .map((row) => {
        const height = Number.isFinite(row.height) ? String(row.height) : ''
        const volume = Number.isFinite(row.volume) ? String(row.volume) : ''
        return `<Row>${cell(height, 'Number')}${cell(volume, 'Number')}</Row>`
      })
      .join('')

    const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="Volume table">
  <Table>
   ${headerRow}
   ${dataRows}
  </Table>
 </Worksheet>
</Workbook>
`

    const blob = new Blob([xml], {
      type: 'application/vnd.ms-excel;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'tank-volume-table.xls'
    anchor.rel = 'noopener'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
  }

  volumeTableBtn.addEventListener('click', showVolumeTable)
  volumeTableHide.addEventListener('click', hideVolumeTable)
  volumeTableExport.addEventListener('click', exportVolumeTableExcel)

  const applyOrientationUi = () => {
    const horizontal = orientationEl.value === 'horizontal'
    const endCap = endCapEl.value as EndCapType
    lenField.hidden = !horizontal && endCap === 'flat'
    updateVolumeTableChrome()
    renderVolumeTable()
  }
  applyOrientationUi()
  orientationEl.addEventListener('change', applyOrientationUi)
  endCapEl.addEventListener('change', applyOrientationUi)

  // Linked P ↔ H ↔ V: the last-edited known field drives the others.
  // Volume solve: pressure or height drives; height solve: volume or pressure.
  let volumeSolveDriver: 'pressure' | 'height' = 'pressure'
  let heightSolveDriver: 'volume' | 'pressure' = 'volume'
  /** Which input last produced liquid height when solving for height. */
  let heightSolvedFrom: 'volume' | 'pressure' | null = null
  const markVolumeDriver = (driver: 'pressure' | 'height') => () => {
    volumeSolveDriver = driver
  }
  const markHeightDriver = (driver: 'volume' | 'pressure') => () => {
    heightSolveDriver = driver
  }
  for (const id of ['pressure', 'pressure-unit']) {
    const el = app.querySelector(`#${id}`)
    el?.addEventListener('input', markVolumeDriver('pressure'))
    el?.addEventListener('change', markVolumeDriver('pressure'))
    el?.addEventListener('input', markHeightDriver('pressure'))
    el?.addEventListener('change', markHeightDriver('pressure'))
  }
  for (const id of ['height', 'height-unit']) {
    const el = app.querySelector(`#${id}`)
    el?.addEventListener('input', markVolumeDriver('height'))
    el?.addEventListener('change', markVolumeDriver('height'))
  }
  for (const id of ['vol', 'vol-unit']) {
    const el = app.querySelector(`#${id}`)
    el?.addEventListener('input', markHeightDriver('volume'))
    el?.addEventListener('change', markHeightDriver('volume'))
  }
  // Prefer pressure → height/volume when the user first checks Solve on Volume.
  app
    .querySelector<HTMLInputElement>('.field[data-field="vol"] .solve-check')
    ?.addEventListener('change', (event) => {
      if ((event.target as HTMLInputElement).checked) {
        volumeSolveDriver = 'pressure'
      }
    })
  // Prefer volume → height (and pressure) when checking Solve on Liquid height.
  app
    .querySelector<HTMLInputElement>('.field[data-field="height"] .solve-check')
    ?.addEventListener('change', (event) => {
      if ((event.target as HTMLInputElement).checked) {
        heightSolveDriver = 'volume'
      }
    })

  wireSolveForm(
    'pressure',
    [
      'density',
      'orientation',
      'end-cap',
      'dia',
      'len',
      'height',
      'offset',
      'head',
      'pressure',
      'vol',
      'density-unit',
      'dia-unit',
      'len-unit',
      'height-unit',
      'offset-unit',
      'head-unit',
      'pressure-unit',
      'vol-unit',
    ],
    (solveFor) => {
      const densityEl = app.querySelector<HTMLInputElement>('#density')!
      const diaEl = app.querySelector<HTMLInputElement>('#dia')!
      const lenEl = app.querySelector<HTMLInputElement>('#len')!
      const heightEl = app.querySelector<HTMLInputElement>('#height')!
      const offsetEl = app.querySelector<HTMLInputElement>('#offset')!
      const headEl = app.querySelector<HTMLInputElement>('#head')!
      const pressureEl = app.querySelector<HTMLInputElement>('#pressure')!
      const volEl = app.querySelector<HTMLInputElement>('#vol')!
      const densityUnit = (
        app.querySelector('#density-unit') as HTMLSelectElement
      ).value as DensityUnit
      const diaUnit = (app.querySelector('#dia-unit') as HTMLSelectElement)
        .value as DiaUnit
      const lenUnit = (app.querySelector('#len-unit') as HTMLSelectElement)
        .value as HeightUnit
      const heightUnit = (
        app.querySelector('#height-unit') as HTMLSelectElement
      ).value as HeightUnit
      const offsetUnit = (
        app.querySelector('#offset-unit') as HTMLSelectElement
      ).value as HeightUnit
      const headUnit = (app.querySelector('#head-unit') as HTMLSelectElement)
        .value as HeightUnit
      const pressureUnit = (
        app.querySelector('#pressure-unit') as HTMLSelectElement
      ).value as PressureUnit
      const volUnit = (app.querySelector('#vol-unit') as HTMLSelectElement)
        .value as VolUnit
      const orientation = orientationEl.value as CylinderOrientation
      const endCap = endCapEl.value as EndCapType

      const diaIn = toInches(num(diaEl), diaUnit)
      const lengthFt = toHeightFeet(num(lenEl), lenUnit)
      const diameterFt = diaIn / 12
      const offsetRaw = num(offsetEl)
      let offsetFt =
        Number.isFinite(offsetRaw) && offsetRaw > 0
          ? toHeightFeet(offsetRaw, offsetUnit)
          : 0
      // Horizontal: valve cannot sit above the top of the cylinder.
      if (
        orientation === 'horizontal' &&
        diameterFt > 0 &&
        offsetFt > diameterFt
      ) {
        offsetFt = diameterFt
        setNum(offsetEl, fromHeightFeet(offsetFt, offsetUnit))
      }
      // Max liquid height input (horizontal: diameter − offset; vertical with heads: shell + 2×head depth − offset).
      const maxHeightFt = maxCylinderLiquidHeightFt(
        orientation,
        diaIn,
        offsetFt,
        lengthFt,
        endCap,
      )

      let heightFt = toHeightFeet(num(heightEl), heightUnit)

      /** Keep the liquid-height cell from exceeding diameter − offset. */
      const clampHeightInput = () => {
        if (!Number.isFinite(maxHeightFt)) return
        if (!(heightFt > maxHeightFt)) return
        heightFt = maxHeightFt
        // Always write back so the typed value cannot stay above the max.
        if (solveFor !== 'height') {
          setNum(heightEl, fromHeightFeet(heightFt, heightUnit))
        }
      }

      if (solveFor === 'pressure') {
        clampHeightInput()
        const headFt = headAboveValveFt(heightFt, offsetFt)
        setNum(headEl, fromHeightFeet(headFt, headUnit))
        const psi = liquidPressurePsi(
          toLbPerFt3(num(densityEl), densityUnit),
          headFt,
        )
        setNum(pressureEl, fromPsi(psi, pressureUnit))
      } else if (solveFor === 'density') {
        clampHeightInput()
        const headFt = headAboveValveFt(heightFt, offsetFt)
        setNum(headEl, fromHeightFeet(headFt, headUnit))
        if (headFt <= 0) {
          densityEl.value = ''
        } else {
          const lbFt3 = liquidDensityFromPressure(
            toPsi(num(pressureEl), pressureUnit),
            headFt,
          )
          setNum(densityEl, fromLbPerFt3(lbFt3, densityUnit))
        }
      } else if (solveFor === 'vol') {
        // Volume is solved from geometry. Pressure and liquid height stay
        // linked: editing pressure updates height (and volume); editing
        // height updates pressure (and volume).
        const densityLbFt3 = toLbPerFt3(num(densityEl), densityUnit)
        if (volumeSolveDriver === 'pressure') {
          const psi = toPsi(num(pressureEl), pressureUnit)
          if (
            Number.isFinite(psi) &&
            psi >= 0 &&
            Number.isFinite(densityLbFt3) &&
            densityLbFt3 > 0
          ) {
            const headFromP = liquidHeightFromPressure(psi, densityLbFt3)
            heightFt = offsetFt + (headFromP > 0 ? headFromP : 0)
            if (Number.isFinite(maxHeightFt) && heightFt > maxHeightFt) {
              heightFt = maxHeightFt
            }
            setNum(heightEl, fromHeightFeet(heightFt, heightUnit))
          } else {
            clampHeightInput()
          }
        } else {
          clampHeightInput()
          if (Number.isFinite(densityLbFt3) && densityLbFt3 > 0) {
            const headFt = headAboveValveFt(heightFt, offsetFt)
            const psi = liquidPressurePsi(densityLbFt3, headFt)
            setNum(pressureEl, fromPsi(psi, pressureUnit))
          }
        }
      } else {
        // Solve for liquid height. Volume or pressure can drive: editing
        // volume updates height and pressure; editing pressure updates
        // height and volume.
        const densityLbFt3 = toLbPerFt3(num(densityEl), densityUnit)
        const applyHeightFromPressure = () => {
          const psi = toPsi(num(pressureEl), pressureUnit)
          if (
            !(
              Number.isFinite(psi) &&
              psi >= 0 &&
              Number.isFinite(densityLbFt3) &&
              densityLbFt3 > 0
            )
          ) {
            return false
          }
          const headFromP = liquidHeightFromPressure(psi, densityLbFt3)
          heightFt = offsetFt + (headFromP > 0 ? headFromP : 0)
          return true
        }
        const applyHeightFromVolume = () => {
          const targetBbls = toBbls(num(volEl), volUnit)
          const fromVolume = liquidHeightFromVolumeAboveOffsetFt(
            orientation,
            diaIn,
            targetBbls,
            offsetFt,
            lengthFt,
            endCap,
          )
          if (!(Number.isFinite(fromVolume) && Number.isFinite(targetBbls))) {
            return false
          }
          heightFt = fromVolume
          return true
        }

        let heightFrom: 'volume' | 'pressure' | null = null
        if (heightSolveDriver === 'pressure') {
          if (applyHeightFromPressure()) heightFrom = 'pressure'
          else if (applyHeightFromVolume()) heightFrom = 'volume'
        } else if (applyHeightFromVolume()) {
          heightFrom = 'volume'
        } else if (applyHeightFromPressure()) {
          heightFrom = 'pressure'
        }
        if (!heightFrom) {
          heightFt = offsetFt
        }
        if (Number.isFinite(maxHeightFt) && heightFt > maxHeightFt) {
          heightFt = maxHeightFt
        }
        setNum(heightEl, fromHeightFeet(heightFt, heightUnit))
        heightSolvedFrom = heightFrom
      }

      // Re-read after solve/clamp and enforce the input max once more.
      heightFt = toHeightFeet(num(heightEl), heightUnit)
      if (Number.isFinite(maxHeightFt) && heightFt > maxHeightFt) {
        heightFt = maxHeightFt
        setNum(heightEl, fromHeightFeet(heightFt, heightUnit))
      }

      const headFt = headAboveValveFt(heightFt, offsetFt)
      setNum(headEl, fromHeightFeet(headFt, headUnit))

      // Keep volume in sync unless volume was the input that set height.
      const volumeIsInput =
        solveFor === 'height' && heightSolvedFrom === 'volume'
      if (!volumeIsInput) {
        const bbls = cylinderVolumeAboveOffsetBbls(
          orientation,
          diaIn,
          heightFt,
          offsetFt,
          lengthFt,
          endCap,
        )
        setNum(volEl, fromBbls(bbls, volUnit))
      }

      // Keep pressure in sync unless pressure is the driving input.
      const pressureIsInput =
        solveFor === 'density' ||
        (solveFor === 'vol' && volumeSolveDriver === 'pressure') ||
        (solveFor === 'height' && heightSolvedFrom === 'pressure')
      if (!pressureIsInput && solveFor !== 'pressure') {
        const densityLbFt3 = toLbPerFt3(num(densityEl), densityUnit)
        if (Number.isFinite(densityLbFt3) && densityLbFt3 > 0) {
          const psi = liquidPressurePsi(densityLbFt3, headFt)
          setNum(pressureEl, fromPsi(psi, pressureUnit))
        }
      }

      renderVolumeTable()
    },
  )
}

function renderErosionalVelocity(): void {
  app.innerHTML = shell(
    'Erosional Velocity',
    `
      <form class="calc-form" id="form">
        ${field('Liquid specific gravity', {
          id: 'sL',
          value: 1,
          min: '0',
          step: '0.01',
          unit: 'water = 1',
        })}
        ${field('Liquid rate', {
          id: 'qL',
          value: 500,
          min: '0',
          unit: 'Bbls/Day',
        })}
        ${field('Gas specific gravity', {
          id: 'sG',
          value: 0.65,
          min: '0',
          step: '0.01',
          unit: 'air = 1',
        })}
        ${field('Gas rate', {
          id: 'qG',
          value: 2000,
          min: '0',
          step: '0.01',
          unitOptions: [
            { value: 'MCFD', label: 'MCFD' },
            { value: 'MMCFD', label: 'MMCFD' },
            { value: 'M3/Day', label: 'm³/Day' },
          ],
          unitId: 'qG-unit',
          unitValue: 'MCFD',
        })}
        ${field('Pipe ID', {
          id: 'dia',
          value: 2.441,
          min: '0',
          unitOptions: [
            { value: 'in', label: 'in' },
            { value: 'mm', label: 'mm' },
          ],
          unitId: 'dia-unit',
          unitValue: 'in',
        })}
        ${field('Pressure', {
          id: 'psia',
          value: 1000,
          min: '0',
          unit: 'psia',
        })}
        ${field('Temperature', {
          id: 'tempF',
          value: 60,
          unit: '°F',
        })}
        ${field('Gas compressibility Z', {
          id: 'z',
          value: 0.9,
          min: '0',
          step: '0.01',
          unit: '—',
        })}
        <div class="field" data-field="c-preset">
          <div class="field-header">
            <span class="field-label">Service condition</span>
          </div>
          <span class="field-controls">
            <select id="c-preset" aria-label="Service condition">
              <option value="100" selected>Continuous solids-free (C = 100)</option>
              <option value="125">Intermittent solids-free (C = 125)</option>
              <option value="150">Continuous clean (C = 150)</option>
              <option value="200">Continuous clean (C = 200)</option>
              <option value="250">Intermittent clean (C = 250)</option>
            </select>
          </span>
        </div>
        ${field('C factor', {
          id: 'c',
          value: 100,
          min: '0',
          unit: 'C',
        })}
        ${field('Gas/liquid ratio', {
          id: 'glr',
          value: '',
          unit: 'scf/bbl',
          solved: true,
        })}
        ${field('Mixture density', {
          id: 'density',
          value: '',
          unit: 'lb/ft³',
          solved: true,
        })}
        ${field('Erosional velocity', {
          id: 've',
          value: '',
          unitOptions: [
            { value: 'ft/sec', label: 'ft/sec' },
            { value: 'm/sec', label: 'm/sec' },
          ],
          unitId: 've-unit',
          unitValue: 'ft/sec',
          solved: true,
        })}
        ${field('Liquid superficial velocity', {
          id: 'vsl',
          value: '',
          unitOptions: [
            { value: 'ft/sec', label: 'ft/sec' },
            { value: 'm/sec', label: 'm/sec' },
          ],
          unitId: 'vsl-unit',
          unitValue: 'ft/sec',
          solved: true,
        })}
        ${field('Gas superficial velocity', {
          id: 'vsg',
          value: '',
          unitOptions: [
            { value: 'ft/sec', label: 'ft/sec' },
            { value: 'm/sec', label: 'm/sec' },
          ],
          unitId: 'vsg-unit',
          unitValue: 'ft/sec',
          solved: true,
        })}
        ${field('Mixture velocity', {
          id: 'vm',
          value: '',
          unitOptions: [
            { value: 'ft/sec', label: 'ft/sec' },
            { value: 'm/sec', label: 'm/sec' },
          ],
          unitId: 'vm-unit',
          unitValue: 'ft/sec',
          solved: true,
        })}
      </form>
    `,
    true,
    'API RP 14E two-phase limit — enter conditions to compute V<sub>e</sub> and superficial velocities',
  )
  wireBack()

  const cEl = app.querySelector<HTMLInputElement>('#c')!
  const cPreset = app.querySelector<HTMLSelectElement>('#c-preset')!

  cPreset.addEventListener('change', () => {
    cEl.value = cPreset.value
    cEl.dispatchEvent(new Event('input', { bubbles: true }))
  })

  wireLiveForm(
    [
      'sL',
      'qL',
      'sG',
      'qG',
      'qG-unit',
      'dia',
      'dia-unit',
      'psia',
      'tempF',
      'z',
      'c',
      've-unit',
      'vsl-unit',
      'vsg-unit',
      'vm-unit',
    ],
    () => {
      const sL = num(app.querySelector<HTMLInputElement>('#sL')!)
      const qL = num(app.querySelector<HTMLInputElement>('#qL')!)
      const sG = num(app.querySelector<HTMLInputElement>('#sG')!)
      const qGEl = app.querySelector<HTMLInputElement>('#qG')!
      const diaEl = app.querySelector<HTMLInputElement>('#dia')!
      const psia = num(app.querySelector<HTMLInputElement>('#psia')!)
      const tempF = num(app.querySelector<HTMLInputElement>('#tempF')!)
      const z = num(app.querySelector<HTMLInputElement>('#z')!)
      const c = num(cEl)
      const qGUnit = (app.querySelector('#qG-unit') as HTMLSelectElement)
        .value as GasRateUnit
      const diaUnit = (app.querySelector('#dia-unit') as HTMLSelectElement)
        .value as DiaUnit
      const veUnit = (app.querySelector('#ve-unit') as HTMLSelectElement)
        .value as VelUnit
      const vslUnit = (app.querySelector('#vsl-unit') as HTMLSelectElement)
        .value as VelUnit
      const vsgUnit = (app.querySelector('#vsg-unit') as HTMLSelectElement)
        .value as VelUnit
      const vmUnit = (app.querySelector('#vm-unit') as HTMLSelectElement)
        .value as VelUnit

      const glrEl = app.querySelector<HTMLInputElement>('#glr')!
      const densityEl = app.querySelector<HTMLInputElement>('#density')!
      const veEl = app.querySelector<HTMLInputElement>('#ve')!
      const vslEl = app.querySelector<HTMLInputElement>('#vsl')!
      const vsgEl = app.querySelector<HTMLInputElement>('#vsg')!
      const vmEl = app.querySelector<HTMLInputElement>('#vm')!

      try {
        const qGMmscfd = toMcfd(num(qGEl), qGUnit) / 1000
        const diameterIn = toInches(num(diaEl), diaUnit)
        const result = calculateApiRp14E(
          {
            liquidSpecificGravity: sL,
            liquidFlowRateBblPerDay: qL,
            gasSpecificGravity: sG,
            gasFlowRateMMscfd: qGMmscfd,
            pressurePsia: psia,
            temperatureRankine: tempF + 460,
            gasCompressibilityZ: z,
          },
          c,
          diameterIn,
        )
        setNum(glrEl, result.gasLiquidRatioScfPerBbl)
        setNum(densityEl, result.mixtureDensityLbPerFt3)
        setNum(veEl, fromFps(result.erosionalVelocityFtPerSec, veUnit))
        setNum(
          vslEl,
          fromFps(result.liquidSuperficialVelocityFtPerSec!, vslUnit),
        )
        setNum(
          vsgEl,
          fromFps(result.gasSuperficialVelocityFtPerSec!, vsgUnit),
        )
        setNum(vmEl, fromFps(result.mixtureVelocityFtPerSec!, vmUnit))
      } catch {
        glrEl.value = ''
        densityEl.value = ''
        veEl.value = ''
        vslEl.value = ''
        vsgEl.value = ''
        vmEl.value = ''
      }
    },
  )
}

function renderMultiphase(): void {
  app.innerHTML = shell(
    'Vertical Multiphase Flow',
    `
      <form class="calc-form" id="form">
        ${sectionTitle('Inputs')}
        ${field('Pipe ID', {
          id: 'tubing-id',
          value: 3,
          min: '0',
          step: '0.01',
          unit: 'in',
          help: 'Inside diameter of the pipe the fluids flow through.',
        })}
        ${field('Liquid rate', {
          id: 'liq-rate',
          value: 600,
          min: '0',
          unit: 'Bbls/Day',
          help: 'Daily liquid volume (oil + water) at stock-tank conditions.',
        })}
        ${field('Gas rate (standard)', {
          id: 'gas-rate',
          value: 2000,
          min: '0',
          step: '0.01',
          unitOptions: [
            { value: 'MMCFD', label: 'MMCFD' },
            { value: 'MCFD', label: 'MCFD' },
            { value: 'ft3/s', label: 'ft³/s' },
          ],
          unitId: 'gas-rate-unit',
          unitValue: 'MCFD',
          help: 'Gas volume rate at standard conditions (14.7 psia, 60 °F). Choose MCFD, MMSCFD, or ft³/s.',
        })}
        ${field('Pressure', {
          id: 'psia',
          value: 1000,
          min: '0',
          unit: 'psia',
          help: 'Local flowing pressure at the calculation point, used to convert standard gas rate to in-situ.',
        })}
        ${field('Temperature', {
          id: 'temp-f',
          value: 150,
          unit: '°F',
          help: 'Local flowing temperature at the calculation point.',
        })}
        ${field('Gas compressibility Z', {
          id: 'z',
          value: 0.9,
          min: '0',
          step: '0.01',
          unit: '—',
          help: 'Real-gas compressibility factor — how much the gas differs from ideal-gas behavior at local P and T.',
        })}
        ${field('Gas rate (in-situ)', {
          id: 'gas-insitu',
          value: '',
          unit: 'ft³/s',
          solved: true,
          help: 'Computed gas volume rate inside the pipe at local P, T, and Z. Used for superficial velocities.',
        })}
        ${field('Liquid density', {
          id: 'rho-l',
          value: 55,
          min: '0',
          unitOptions: [
            { value: 'lbs/cuft', label: 'lbs/cuft' },
            { value: 'lbs/gal', label: 'lbs/gal' },
            { value: 'gm/mL', label: 'gm/mL' },
          ],
          unitId: 'rho-l-unit',
          unitValue: 'lbs/cuft',
          help: 'Mass per unit volume of the liquid phase. Choose lbs/cuft, lbs/gal, or gm/mL.',
        })}
        ${field('Gas density', {
          id: 'rho-g',
          value: 3,
          min: '0',
          step: '0.01',
          unitOptions: [
            { value: 'lbm/ft3', label: 'lbm/ft³' },
            { value: 'sg', label: 'air = 1' },
          ],
          unitId: 'rho-g-unit',
          unitValue: 'lbm/ft3',
          help: 'In-situ mass per unit volume of the gas phase, or specific gravity relative to air. Gravity (air = 1) is converted to in-situ density using pressure, temperature, and Z.',
        })}
        ${field('Interfacial tension', {
          id: 'sigma',
          value: 20,
          min: '0',
          unit: 'dyne/cm',
          help: 'Surface tension between gas and liquid. Affects bubble rise speed and the onset of annular flow.',
        })}
        ${field('Liquid viscosity', {
          id: 'mu-l',
          value: 1,
          min: '0',
          step: '0.01',
          unit: 'cP',
          help: 'Liquid dynamic viscosity — resistance of the liquid to flow.',
        })}
        ${field('Gas viscosity', {
          id: 'mu-g',
          value: 0.015,
          min: '0',
          step: '0.001',
          unit: 'cP',
          help: 'Gas dynamic viscosity — resistance of the gas to flow.',
        })}
        ${field('Pipe roughness', {
          id: 'roughness',
          value: 0.0018,
          min: '0',
          step: '0.0001',
          unit: 'in',
          help: 'Absolute wall roughness used in the NORSOK M-506 friction factor. Typical new steel ≈ 0.0018 in.',
        })}
        ${field('API 14E C factor', {
          id: 'c-factor',
          value: 100,
          min: '0',
          unit: 'C',
          help: 'Empirical constant in the API RP 14E erosional velocity limit Ve = C / √ρm. Often 100–125 for solids-free continuous service.',
        })}

        ${sectionTitle('Regime')}
        ${textOut(
          'Flow regime',
          'regime',
          undefined,
          'Bubble, slug/churn, or annular — how gas and liquid are arranged in the pipe at these conditions.',
        )}
        ${field('Vsl', {
          id: 'vsl',
          value: '',
          unit: 'ft/s',
          solved: true,
          help: 'Liquid superficial velocity: liquid volumetric rate divided by pipe area (as if liquid alone filled the pipe).',
        })}
        ${field('Vsg', {
          id: 'vsg',
          value: '',
          unit: 'ft/s',
          solved: true,
          help: 'Gas superficial velocity: in-situ gas volumetric rate divided by pipe area.',
        })}
        ${field('Vm', {
          id: 'vm',
          value: '',
          unit: 'ft/s',
          solved: true,
          help: 'Mixture velocity = Vsl + Vsg.',
        })}
        ${field('Bubble → slug Vsg', {
          id: 'vsg-bub-slug',
          value: '',
          unit: 'ft/s',
          solved: true,
          help: 'Predicted gas superficial velocity where flow leaves bubble and enters slug/churn (Hasan–Kabir).',
        })}
        ${field('Slug → annular Vsg', {
          id: 'vsg-slug-ann',
          value: '',
          unit: 'ft/s',
          solved: true,
          help: 'Predicted gas superficial velocity where flow becomes annular (Taitel/Turner criterion).',
        })}
        ${field('Kutateladze Ku_G', {
          id: 'ku',
          value: '',
          unit: '—',
          solved: true,
          help: 'Dimensionless gas velocity. Annular onset is typically near Ku_G ≈ 3.1.',
        })}

        ${sectionTitle('Holdup / Density')}
        ${field('Void fraction', {
          id: 'void',
          value: '',
          unit: '—',
          solved: true,
          help: 'Fraction of the pipe cross-section occupied by gas.',
        })}
        ${field('Liquid holdup', {
          id: 'holdup',
          value: '',
          unit: '—',
          solved: true,
          help: 'Fraction of the pipe cross-section occupied by liquid (1 − void fraction).',
        })}
        ${field('Mixture density (slip)', {
          id: 'rho-slip',
          value: '',
          unit: 'lbm/ft³',
          solved: true,
          help: 'Average mixture density using liquid holdup and gas void fraction (accounts for slip between phases).',
        })}

        ${sectionTitle('API RP 14E Screen')}
        ${field('Erosional velocity', {
          id: 've',
          value: '',
          unit: 'ft/s',
          solved: true,
          help: 'API RP 14E erosional velocity limit Ve = C / √ρm. Stay below this to reduce erosion risk.',
        })}
        ${textOut(
          'Below erosional limit',
          'erosional-ok',
          undefined,
          'Whether the mixture velocity Vm is below the API RP 14E erosional velocity limit.',
        )}

        ${sectionTitle('Annular Film / Shear')}
        ${field('Entrainment fraction E', {
          id: 'entrainment',
          value: '',
          unit: '—',
          solved: true,
          help: 'Fraction of the liquid carried as droplets in the gas core (Ishii–Mishima). Shown for annular flow only.',
        })}
        ${field('Film Reynolds number', {
          id: 're-film',
          value: '',
          unit: '—',
          solved: true,
          help: 'How turbulent the wall liquid film is. Values below about 1000 are treated as laminar.',
        })}
        ${textOut(
          'Film regime',
          'film-regime',
          undefined,
          'Whether the wall liquid film is laminar or turbulent based on film Reynolds number.',
        )}
        ${field('Film thickness', {
          id: 'delta',
          value: '',
          unit: 'in',
          solved: true,
          help: 'Thickness of the liquid film on the wall in annular flow.',
        })}
        ${field('Interfacial shear τᵢ', {
          id: 'tau-i',
          value: '',
          unit: 'Pa',
          solved: true,
          help: 'Shear stress at the gas–film interface (Wallis wavy-film friction).',
        })}
        ${field('Wall shear τ_w (annular)', {
          id: 'tau-w',
          value: '',
          unit: 'Pa',
          solved: true,
          help: 'Wall shear from the annular-film force balance. Useful for film/inhibitor stability checks.',
        })}

        ${sectionTitle('NORSOK M-506')}
        ${field('Wall shear τ_w (NORSOK)', {
          id: 'tau-norsok',
          value: '',
          unit: 'Pa',
          solved: true,
          help: 'Mixture-based wall shear stress from NORSOK M-506:2017 — the S value used in the CO₂ corrosion flow correction.',
        })}
        ${field('τ_w / 19 Pa', {
          id: 'norsok-ratio',
          value: '',
          unit: '—',
          solved: true,
          help: 'Ratio of NORSOK wall shear to the 19 Pa reference used in the NORSOK flow correction factor.',
        })}
      </form>
    `,
    true,
    'Enter standard gas rate + P, T, Z — tap ? next to a label for a short explanation',
  )
  wireBack()
  wireFieldHelp()

  const clearAnnular = () => {
    for (const id of [
      'entrainment',
      're-film',
      'delta',
      'tau-i',
      'tau-w',
    ]) {
      const el = app.querySelector<HTMLInputElement>(`#${id}`)
      if (el) el.value = ''
    }
    const filmRegime = app.querySelector<HTMLInputElement>('#film-regime')
    if (filmRegime) filmRegime.value = '—'
  }

  wireLiveForm(
    [
      'tubing-id',
      'liq-rate',
      'gas-rate',
      'gas-rate-unit',
      'psia',
      'temp-f',
      'z',
      'rho-l',
      'rho-l-unit',
      'rho-g',
      'rho-g-unit',
      'sigma',
      'mu-l',
      'mu-g',
      'roughness',
      'c-factor',
    ],
    () => {
      const tubingIdIn = num(app.querySelector<HTMLInputElement>('#tubing-id')!)
      const liqBblDay = num(app.querySelector<HTMLInputElement>('#liq-rate')!)
      const gasRaw = num(app.querySelector<HTMLInputElement>('#gas-rate')!)
      const gasUnit = (app.querySelector('#gas-rate-unit') as HTMLSelectElement)
        .value as StdGasRateUnit
      const psia = num(app.querySelector<HTMLInputElement>('#psia')!)
      const tempF = num(app.querySelector<HTMLInputElement>('#temp-f')!)
      const zFactor = num(app.querySelector<HTMLInputElement>('#z')!)
      const gasInSituEl = app.querySelector<HTMLInputElement>('#gas-insitu')!

      const setText = (id: string, value: string) => {
        const el = app.querySelector<HTMLInputElement>(`#${id}`)
        if (el) el.value = value
      }
      const clearNum = (id: string) => {
        const el = app.querySelector<HTMLInputElement>(`#${id}`)
        if (el) el.value = ''
      }

      let gasRateFt3PerS: number
      try {
        const stdFt3PerS = stdGasRateToFt3PerS(gasRaw, gasUnit)
        gasRateFt3PerS = stdToInSituGasRateFt3PerS(
          stdFt3PerS,
          psia,
          tempF,
          zFactor,
        )
        setNum(gasInSituEl, gasRateFt3PerS)
      } catch {
        gasInSituEl.value = ''
        setText('regime', '')
        setText('erosional-ok', '')
        setText('film-regime', '')
        for (const id of [
          'vsl',
          'vsg',
          'vm',
          'vsg-bub-slug',
          'vsg-slug-ann',
          'ku',
          'void',
          'holdup',
          'rho-slip',
          've',
          'tau-norsok',
          'norsok-ratio',
        ]) {
          clearNum(id)
        }
        clearAnnular()
        return
      }

      try {
        const liquidDensityUnit = (
          app.querySelector('#rho-l-unit') as HTMLSelectElement
        ).value as DensityUnit
        const gasDensityUnit = (
          app.querySelector('#rho-g-unit') as HTMLSelectElement
        ).value as GasDensityUnit
        const inputs: WellInputs = {
          tubingIdIn,
          liquidRateFt3PerS: bblPerDayToFt3PerS(liqBblDay),
          gasRateFt3PerS,
          liquidDensityLbmFt3: toLbPerFt3(
            num(app.querySelector<HTMLInputElement>('#rho-l')!),
            liquidDensityUnit,
          ),
          gasDensityLbmFt3: toGasDensityLbPerFt3(
            num(app.querySelector<HTMLInputElement>('#rho-g')!),
            gasDensityUnit,
            psia,
            tempF,
            zFactor,
          ),
          interfacialTensionDyneCm: num(
            app.querySelector<HTMLInputElement>('#sigma')!,
          ),
          liquidViscosityCp: num(app.querySelector<HTMLInputElement>('#mu-l')!),
          gasViscosityCp: num(app.querySelector<HTMLInputElement>('#mu-g')!),
          pipeRoughnessIn: num(
            app.querySelector<HTMLInputElement>('#roughness')!,
          ),
        }
        const cFactor = num(app.querySelector<HTMLInputElement>('#c-factor')!)
        const result = runFullCalculation(inputs, {
          erosionalCFactor: cFactor,
        })
        const { regime, holdup, erosional, norsokWallShear } = result

        setText('regime', regime.regime)
        setNum(app.querySelector<HTMLInputElement>('#vsl')!, regime.Vsl)
        setNum(app.querySelector<HTMLInputElement>('#vsg')!, regime.Vsg)
        setNum(app.querySelector<HTMLInputElement>('#vm')!, regime.Vm)
        setNum(
          app.querySelector<HTMLInputElement>('#vsg-bub-slug')!,
          regime.bubbleToSlugTransitionVsgFtPerS,
        )
        setNum(
          app.querySelector<HTMLInputElement>('#vsg-slug-ann')!,
          regime.slugChurnToAnnularTransitionVsgFtPerS,
        )
        setNum(app.querySelector<HTMLInputElement>('#ku')!, regime.kutateladzeNumber)

        setNum(app.querySelector<HTMLInputElement>('#void')!, holdup.voidFraction)
        setNum(
          app.querySelector<HTMLInputElement>('#holdup')!,
          holdup.liquidHoldup,
        )
        setNum(
          app.querySelector<HTMLInputElement>('#rho-slip')!,
          holdup.mixtureDensitySlipLbmFt3,
        )

        setNum(
          app.querySelector<HTMLInputElement>('#ve')!,
          erosional.erosionalVelocityFtPerS,
        )
        setText(
          'erosional-ok',
          erosional.belowErosionalLimit ? 'Yes' : 'No — above limit',
        )

        setNum(
          app.querySelector<HTMLInputElement>('#tau-norsok')!,
          norsokWallShear.wallShearStressPa,
        )
        setNum(
          app.querySelector<HTMLInputElement>('#norsok-ratio')!,
          norsokWallShear.wallShearStressPa / 19,
        )

        if (
          result.entrainment &&
          result.film &&
          result.shear &&
          result.filmThickness
        ) {
          setNum(
            app.querySelector<HTMLInputElement>('#entrainment')!,
            result.entrainment.entrainmentFraction,
          )
          setNum(
            app.querySelector<HTMLInputElement>('#re-film')!,
            result.film.filmReynoldsNumber,
          )
          setText(
            'film-regime',
            result.film.filmRegimeLaminar ? 'Laminar' : 'Turbulent',
          )
          setNum(
            app.querySelector<HTMLInputElement>('#delta')!,
            result.filmThickness.filmThicknessIn,
          )
          setNum(
            app.querySelector<HTMLInputElement>('#tau-i')!,
            result.shear.interfacialShearPa,
          )
          setNum(
            app.querySelector<HTMLInputElement>('#tau-w')!,
            result.shear.wallShearStressPa,
          )
        } else {
          clearAnnular()
        }
      } catch {
        setText('regime', '')
        setText('erosional-ok', '')
        setText('film-regime', '')
        for (const id of [
          'vsl',
          'vsg',
          'vm',
          'vsg-bub-slug',
          'vsg-slug-ann',
          'ku',
          'void',
          'holdup',
          'rho-slip',
          've',
          'tau-norsok',
          'norsok-ratio',
        ]) {
          clearNum(id)
        }
        clearAnnular()
      }
    },
  )
}

function navigate(id: CalcId): void {
  history.replaceState(null, '', id === 'home' ? '#' : `#${id}`)
  switch (id) {
    case 'dosage':
      renderDosage('Production Dosage Calculation')
      break
    case 'pipeline-dosage':
      renderDosage('Pipeline Dosage Calculation', { milsFilm: true })
      break
    case 'displacement':
      renderDisplacement()
      break
    case 'liquid-velocity':
      renderLiquidVelocity()
      break
    case 'gas-velocity':
      renderGasVelocity()
      break
    case 'ion-lbs':
      renderIonLbs()
      break
    case 'scavenger-efficiency':
      renderScavengerEfficiency()
      break
    case 'tank-volume':
      renderTankVolume()
      break
    case 'erosional-velocity':
      renderErosionalVelocity()
      break
    case 'multiphase':
      renderMultiphase()
      break
    default:
      renderHome()
  }
}

function routeFromHash(): void {
  let hash = location.hash.replace(/^#/, '')
  if (hash === 'liquid-pressure') hash = 'tank-volume'
  const known = CALCS.some((c) => c.id === hash)
  navigate(known ? (hash as CalcId) : 'home')
}

window.addEventListener('hashchange', routeFromHash)
routeFromHash()
