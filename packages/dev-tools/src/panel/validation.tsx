import { useContext, useEffect, useId, useMemo, useState } from 'react';
import { createListCollection, Select } from '@ark-ui/react/select';
import { EnvironmentProvider } from '@ark-ui/react/environment';
import { Portal } from '@ark-ui/react/portal';
import type { StructurePanelValidator } from '../panel.js';
import { pdfValidationFlavourIds, pdfValidationFlavours, type PdfValidationFlavour, type PdfValidationReport } from '../validation.js';
import { PopupContainer } from './popups.js';

/** What to validate against: one flavour, or whatever the file declares. */
type Choice = PdfValidationFlavour | 'declared';

type Outcome =
  | { reports: PdfValidationReport[] }
  /** Asked for what the file declares, and it declares nothing. */
  | { undeclared: true }
  | { error: unknown };

const describe = (error: unknown) => error instanceof Error ? error.message : String(error);
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const name = (id: PdfValidationFlavour) => pdfValidationFlavours[id] ?? id;

/** An entry in the list of what to validate against. */
interface Item { value: Choice; label: string }

const declared: Item = { value: 'declared', label: 'What the file declares' };

/** The standards in the list, under the family each belongs to (PDF/UA, PDF/A, WTPDF), in their order. */
const families = pdfValidationFlavourIds.reduce<{ family: string; items: Item[] }[]>((groups, id) => {
  const family = /^(PDF\/UA|PDF\/A|WTPDF)\b/.exec(name(id))?.[1] ?? 'Other';
  const item = { value: id, label: name(id) };
  const last = groups.at(-1);
  if (last?.family === family) last.items.push(item);
  else groups.push({ family, items: [item] });
  return groups;
}, []);

// The keys move through the list in this order, the order it is drawn in.
const standards = createListCollection({ items: families.flatMap(({ items }) => items) });
const withDeclared = createListCollection({ items: [declared, ...standards.items] });

function Option({ item, hint }: { item: Item; hint?: string }) {
  const id = useId();
  // Named by its text alone; the hint describes it.
  const described = hint ? { 'aria-labelledby': `${id}text`, 'aria-describedby': `${id}hint` } : {};
  return (
    <Select.Item className="tf-flavour-option" item={item} {...described}>
      <Select.ItemIndicator className="tf-flavour-check" />
      <Select.ItemText id={`${id}text`}>{item.label}</Select.ItemText>
      {hint ? <span id={`${id}hint`} className="tf-flavour-hint">{hint}</span> : null}
    </Select.Item>
  );
}

/**
 * What to validate against: what the file declares, when the validator can read that, or one standard. Ark's select
 * rather than the page's own: a native list looks different in each browser, and it cannot be styled. Ark rather than
 * Radix: Radix asks the page's document where focus is, and in the panel's shadow root that is the root's host, so its
 * arrow keys only reach the first and the last standard.
 */
function FlavourPicker({ choice, onChoice, detects }: { choice: Choice; onChoice: (choice: Choice) => void; detects: boolean }) {
  const container = useContext(PopupContainer);
  const portal = useMemo(() => ({ current: container }), [container]);
  const label = useId();
  // Not until the panel's root is there: the list goes in it, and Ark looks for its parts, and for focus, in the
  // root's shadow root rather than the page's document.
  if (!container) return null;
  return (
    <EnvironmentProvider value={container.getRootNode()}>
      <Select.Root
        className="tf-flavour-root"
        collection={detects ? withDeclared : standards}
        value={[choice]}
        onValueChange={({ value: [value] }) => { if (value) onChoice(value as Choice); }}
        ids={{ label }}
        positioning={{ placement: 'bottom-start', strategy: 'fixed', gutter: 4 }}
        lazyMount
        unmountOnExit
      >
        <span id={label} hidden>What to validate against</span>
        <Select.Trigger className="tf-flavour">
          <Select.ValueText />
          <span className="tf-flavour-arrow" aria-hidden="true" />
        </Select.Trigger>
        <Portal container={portal}>
          <Select.Positioner>
            <Select.Content className="tf-flavour-list">
              {detects ? (
                <>
                  <Option item={declared} hint="The standards named in the file’s metadata" />
                  <div className="tf-flavour-separator" aria-hidden="true" />
                </>
              ) : null}
              {families.map(({ family, items }) => (
                <Select.ItemGroup key={family}>
                  <Select.ItemGroupLabel className="tf-flavour-family">{family}</Select.ItemGroupLabel>
                  {items.map(item => <Option key={item.value} item={item} />)}
                </Select.ItemGroup>
              ))}
            </Select.Content>
          </Select.Positioner>
        </Portal>
      </Select.Root>
    </EnvironmentProvider>
  );
}

/** What veraPDF logged while reading the file; a pass with messages means it validated what it could read. */
function Logs({ report }: { report: PdfValidationReport }) {
  const logs = report.logs ?? [];
  if (logs.length === 0) return null;
  return (
    <details className="tf-logs" open={report.compliant}>
      <summary>veraPDF logged {plural(logs.length, 'message')} while reading the file{report.compliant ? ': it validated what it could read' : ''}</summary>
      <ul>
        {logs.map((log, position) => <li key={position}><span className="tf-problem-page">{log.level}{log.occurrences > 1 ? ` (${log.occurrences}×)` : ''}:</span> {log.message}</li>)}
      </ul>
    </details>
  );
}

function Report({ report }: { report: PdfValidationReport }) {
  if (report.compliant) {
    return (
      <>
        <p className="tf-banner" data-tone="ok">
          Passes veraPDF’s {name(report.flavour)} rules ({plural(report.totalAssertions, 'check')}). That is a machine check: it does not show that the document is accessible.
        </p>
        <Logs report={report} />
      </>
    );
  }
  const failedChecks = report.failedRules.reduce((sum, rule) => sum + rule.failedChecks, 0);
  return (
    <div className="tf-problems tf-failed-rules">
      <h2>Fails {plural(report.failedRules.length, 'rule')} of {name(report.flavour)}: {failedChecks} of {plural(report.totalAssertions, 'check')}</h2>
      <ul>
        {report.failedRules.map(rule => (
          <li key={`${rule.specification} ${rule.clause} ${rule.test}`}>
            <details className="tf-rule">
              <summary className="tf-problem">
                <span className="tf-problem-page">{rule.specification}, {rule.clause}, test {rule.test}{rule.failedChecks > 1 ? ` (${rule.failedChecks}×)` : ''}:</span>{' '}
                {rule.message}
                {(rule.tags ?? []).map(tag => <span key={tag} className="tf-rule-tag">{tag}</span>)}
              </summary>
              <ol className="tf-rule-checks">
                {(rule.checks ?? [{ context: rule.context, error: '' }]).map((check, position) => (
                  <li key={position}>
                    {check.error ? <span>{check.error}</span> : null}
                    <span className="tf-rule-context" title="Where the check failed, in veraPDF’s model of the file">{check.context}</span>
                  </li>
                ))}
                {rule.checks && rule.failedChecks > rule.checks.length ? <li className="tf-rule-more">… and {rule.failedChecks - rule.checks.length} more</li> : null}
              </ol>
            </details>
          </li>
        ))}
      </ul>
      <Logs report={report} />
    </div>
  );
}

/**
 * veraPDF's findings, the view beside the tags and the page: what to validate against, a button, and the verdict
 * with each failed rule and its checks. With a validator that can read what a file declares, every PDF is validated
 * against that without being asked, and a PDF that declares nothing says so. Otherwise nothing is validated until
 * the button is used. Either way each new PDF is then validated the same way, so the verdict follows the template
 * being edited, and the last verdict stays on show until the new one is in.
 */
export function Validation({ validator, bytes, active = true }: { validator: StructurePanelValidator; bytes?: Uint8Array; active?: boolean }) {
  const detects = typeof validator.detectFlavours === 'function';
  const [choice, setChoice] = useState<Choice>(detects ? 'declared' : 'ua1');
  // What to validate against, on every PDF; `run` counts the presses of the button, so the same choice runs again.
  // A validator that can read what a file declares starts without being asked: there is no choice to wait for.
  const [asked, setAsked] = useState<{ choice: Choice; run: number } | undefined>(detects ? { choice: 'declared', run: 0 } : undefined);
  const [outcome, setOutcome] = useState<Outcome>();
  const [running, setRunning] = useState(false);
  useEffect(() => {
    // Not while the panel is closed: the PDF on show when it opens is validated then.
    if (asked === undefined || bytes === undefined || !active) return;
    let current = true;
    setRunning(true);
    (async () => {
      let next: Outcome;
      try {
        // Copies: a validator in a worker may transfer what it is given.
        const flavours = asked.choice === 'declared' ? await validator.detectFlavours!(bytes.slice()) : [asked.choice];
        if (flavours.length === 0) next = { undeclared: true };
        else {
          const reports: PdfValidationReport[] = [];
          for (const flavour of flavours) reports.push(await validator.validate(bytes.slice(), { flavour }));
          next = { reports };
        }
      } catch (error) {
        next = { error };
      }
      if (!current) return;
      setOutcome(next);
      setRunning(false);
    })();
    return () => { current = false; };
  }, [validator, bytes, asked, active]);

  return (
    <section className="tf-validation" aria-label="veraPDF validation">
      <div className="tf-validation-bar">
        <div className="tf-choice">
          <span className="tf-title">veraPDF</span>
          <FlavourPicker choice={choice} onChoice={setChoice} detects={detects} />
        </div>
        <button type="button" className="tf-side tf-validate" disabled={bytes === undefined || running} onClick={() => setAsked(previous => ({ choice, run: (previous?.run ?? 0) + 1 }))}>
          Validate
        </button>
        {running ? <span className="tf-reading" role="status">Validating…</span> : null}
        {asked === undefined ? <span className="tf-validation-hint">{bytes === undefined ? 'No PDF yet.' : 'Checks the file against the standard’s machine-checkable rules, with veraPDF.'}</span> : null}
      </div>
      <div className="tf-validation-results" role="status">
        {!outcome ? null : 'error' in outcome ? (
          <p className="tf-banner" data-tone="error" role="alert">veraPDF could not validate the PDF: {describe(outcome.error)}</p>
        ) : 'undeclared' in outcome ? (
          <p className="tf-banner" data-tone="quiet">The PDF declares no standard in its metadata, so there is nothing to validate it against. Pick one above to validate against it anyway.</p>
        ) : (
          <>
            {outcome.reports.length > 1 ? <p className="tf-banner" data-tone="quiet">The PDF declares {outcome.reports.map(report => name(report.flavour)).join(' and ')}.</p> : null}
            {outcome.reports.map(report => <Report key={report.flavour} report={report} />)}
          </>
        )}
      </div>
    </section>
  );
}
