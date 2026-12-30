import { useState } from 'react';
import type { FactCorrection, SubmissionDetail } from '../../../shared/domain';
import { Button } from '../../ui/button';
import { sourcePosition } from '../../ui/domain';
import { Callout } from '../../ui/feedback';
import { Field, Input, Select, Textarea } from '../../ui/form';
import { Dialog } from '../../ui/overlay';
import { appliedCorrections, correctionNote, correctionTitle, HINT, sameCorrectable, savedDisplay, type Correctable } from './correctable';
import { useReviewedChange } from './use-reviewed-change';

/** The server takes no more than this. */
const MAX_LENGTH = { value: 2000, reason: 1000 } as const;

export function CorrectionDialog({ detail, target, onClose }: { detail: SubmissionDetail; target: Correctable | null; onClose: () => void }) {
  return target ? <CorrectionForm key={target.id} detail={detail} target={target} onClose={onClose} /> : null;
}

function CorrectionForm({ detail, target, onClose }: { detail: SubmissionDetail; target: Correctable; onClose: () => void }) {
  const [value, setValue] = useState(target.value === null ? '' : target.display);
  const [reason, setReason] = useState('');
  const { file, isRefreshed, errors, setErrors, send, isPending } = useReviewedChange(detail, `facts/${encodeURIComponent(target.id)}/correct`, { success: 'Correction saved. Checks are being recomputed.', onSuccess: onClose });
  const analysis = file.analysis!;
  const current = sameCorrectable(analysis, target);
  const options = target.options ?? (target.valueType === 'boolean' ? ['Yes', 'No'] : null);
  const saved = savedDisplay(target.valueType, value);

  const change = (next: string) => {
    setValue(next);
    const { value: _settled, ...others } = errors;
    setErrors(others);
  };
  const submit = () => {
    const next: Record<string, string> = {};
    if (saved === null) next.value = options ? 'Choose the corrected value.' : HINT[target.valueType];
    else if (saved === current?.display) next.value = 'This is the same as the current value.';
    if (reason.trim().length < 8) next.reason = 'Say where the corrected value comes from.';
    setErrors(next);
    if (Object.keys(next).length === 0) send({ value, reason });
  };
  // Short forms such as "34.5 mil" are accepted, so the form says what they come to.
  const reading = saved !== null && saved !== current?.display ? `Will be saved as ${saved}.` : HINT[target.valueType];
  return (
    <Dialog
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={correctionTitle(target)}
      description="The original value and its source stay on the record. Every check that uses this value runs again."
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={isPending} disabled={!current} onClick={submit}>Save correction</Button></>}
    >
      <div className="space-y-4">
        {errors.form ? <Callout tone="danger" role="alert">{errors.form}</Callout> : null}
        <OnFile heading={isRefreshed ? 'Value on file now' : 'Value on file'} current={current} opened={target} correction={appliedCorrections(file).get(target.id)} version={analysis.version} />
        <Field label="Corrected value" required hint={options || target.valueType === 'text' || errors.value ? null : reading} error={errors.value ?? null}>
          {(p) => options
            ? <Select {...p} value={value} onChange={(e) => change(e.target.value)} className="block w-full"><option value="">Choose</option>{options.map((option) => <option key={option}>{option}</option>)}</Select>
            : <Input {...p} value={value} maxLength={MAX_LENGTH.value} onChange={(e) => change(e.target.value)} />}
        </Field>
        <Field label="Reason" required hint="For example: Confirmed by phone with the broker on December 29." error={errors.reason ?? null}>
          {(p) => <Textarea {...p} rows={3} maxLength={MAX_LENGTH.reason} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
      </div>
    </Dialog>
  );
}

function OnFile({ heading, current, opened, correction, version }: { heading: string; current: Correctable | null; opened: Correctable; correction: FactCorrection | undefined; version: number }) {
  const source = current?.sources[0];
  return (
    <div data-testid="value-on-file" className="rounded-md border border-line bg-raised px-3 py-2.5 text-sm">
      <p className="text-xs text-muted">{heading}</p>
      <p className="mt-0.5 font-medium">{!current ? `Version ${version} no longer has this value.` : current.value === null ? 'Not found in the documents' : current.display}</p>
      {correction ? <p className="mt-0.5 text-xs text-ink-2">{correctionNote(correction)}</p>
        : current && current.display !== opened.display ? <p className="mt-0.5 text-xs text-ink-2">It was {opened.display} when you opened this.</p> : null}
      {source ? <p className="mt-1 text-xs text-muted">{source.filename}, {sourcePosition(source)}: "{source.quote}"</p> : null}
    </div>
  );
}
