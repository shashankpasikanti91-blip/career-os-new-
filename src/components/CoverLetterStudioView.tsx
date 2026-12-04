import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CloudUpload,
  Download,
  FileText,
  History,
  PenLine,
  RotateCcw,
  Save,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiDownloadBlob, apiFetch } from '../lib/workspaceAuth.ts';
import type {
  CoverLetterApproach,
  DocumentVersion,
  JobWithMatch,
  ProseQualityCheck,
} from '../types/career.ts';

interface CoverLetterStudioViewProps {
  documents: DocumentVersion[];
  jobs: JobWithMatch[];
  googleToken?: string | null;
  driveConnected?: boolean;
  searchQuery: string;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
  onRequestSaveToDrive?: (doc: DocumentVersion, format: 'pdf' | 'docx') => void;
  onRequestCreateGoogleDoc?: (doc: DocumentVersion) => void;
}

type RewriteActionType =
  | 'IMPROVE_GRAMMAR'
  | 'MORE_NATURAL'
  | 'MAKE_CONCISE'
  | 'TECHNICAL_POLISH'
  | 'REMOVE_CLICHES'
  | 'REWRITE_INTRO'
  | 'CUSTOM';

const REWRITE_ACTIONS: Array<{ key: RewriteActionType; label: string }> = [
  { key: 'MORE_NATURAL', label: 'Sound More Natural' },
  { key: 'IMPROVE_GRAMMAR', label: 'Fix Grammar' },
  { key: 'MAKE_CONCISE', label: 'Make Concise' },
  { key: 'TECHNICAL_POLISH', label: 'Technical Polish' },
  { key: 'REMOVE_CLICHES', label: 'Remove Clichés' },
  { key: 'REWRITE_INTRO', label: 'Rewrite Intro' },
  { key: 'CUSTOM', label: 'Custom Instruction' },
];

const APPROACH_OPTIONS: Array<{ key: CoverLetterApproach; label: string; desc: string }> = [
  {
    key: 'STANDARD_PROFESSIONAL',
    label: 'Standard Professional (250–350w)',
    desc: 'Balanced natural business letter aligning experience with role goals.',
  },
  {
    key: 'TECHNICAL_ACHIEVEMENT',
    label: 'Technical & Achievement Focused',
    desc: 'Highlights verified architecture, systems, and tools used.',
  },
  {
    key: 'CONCISE_DIRECT',
    label: 'Concise & Direct (180–250w)',
    desc: 'Sharp executive summary covering the top 2–3 matching reasons.',
  },
];

export const CoverLetterStudioView: React.FC<CoverLetterStudioViewProps> = ({
  documents,
  jobs,
  googleToken,
  driveConnected = false,
  searchQuery,
  onRefresh,
  onNotify,
  onRequestSaveToDrive,
  onRequestCreateGoogleDoc,
}) => {
  const coverLetters = useMemo(
    () => documents.filter((d) => d.docType === 'COVER_LETTER'),
    [documents]
  );

  const [countryFilter, setCountryFilter] = useState<'ALL' | 'IN' | 'MY' | 'SG' | 'AU'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'DRAFT' | 'APPROVED' | 'ARCHIVED'>('ALL');
  const [selectedDocId, setSelectedDocId] = useState<number | null>(coverLetters[0]?.id ?? null);

  // Generator controls
  const [genJobId, setGenJobId] = useState<number | ''>(jobs[0]?.id ?? '');
  const [genCountryStyle, setGenCountryStyle] = useState<string>(jobs[0]?.countryCode || 'SG');
  const [genApproach, setGenApproach] = useState<CoverLetterApproach>('STANDARD_PROFESSIONAL');
  const [generating, setGenerating] = useState(false);

  // Interactive Editor + AI Section Rewriter
  const [editorDraft, setEditorDraft] = useState('');
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [selectedExcerpt, setSelectedExcerpt] = useState('');
  const [rewriteAction, setRewriteAction] = useState<RewriteActionType>('MORE_NATURAL');
  const [customInstruction, setCustomInstruction] = useState('');
  const [rewriting, setRewriting] = useState(false);
  const [diffProposal, setDiffProposal] = useState<{
    original: string;
    revised: string;
    updatedMarkdown: string;
    rationale: string;
  } | null>(null);
  const [qualityCheck, setQualityCheck] = useState<ProseQualityCheck | null>(null);
  const [savingVersion, setSavingVersion] = useState(false);

  const filteredLetters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return coverLetters.filter((doc) => {
      if (countryFilter !== 'ALL' && doc.countryStyle !== countryFilter) return false;
      if (statusFilter !== 'ALL' && doc.approvalStatus !== statusFilter) return false;
      if (q) {
        const hay = `${doc.title} ${doc.countryStyle} ${doc.writingApproach} ${doc.contentMarkdown}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [coverLetters, countryFilter, statusFilter, searchQuery]);

  const activeDoc = useMemo(
    () => coverLetters.find((d) => d.id === selectedDocId) || filteredLetters[0] || null,
    [coverLetters, filteredLetters, selectedDocId]
  );

  useEffect(() => {
    if (activeDoc) {
      setEditorDraft(activeDoc.contentMarkdown);
      setUndoStack([]);
      setDiffProposal(null);
      setQualityCheck(null);
    }
  }, [activeDoc?.id, activeDoc?.versionNumber]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genJobId) return;
    setGenerating(true);
    try {
      const res = await apiFetch<{ document: DocumentVersion; qualityCheck: ProseQualityCheck }>(
        '/api/cover-letters/generate',
        {
          method: 'POST',
          body: JSON.stringify({
            jobId: Number(genJobId),
            countryStyle: genCountryStyle,
            writingApproach: genApproach,
          }),
        }
      );
      await onRefresh();
      setSelectedDocId(res.document.id);
      setQualityCheck(res.qualityCheck);
      onNotify('success', `Generated individual Cover Letter v${res.document.versionNumber} (${genCountryStyle} style).`);
    } catch (err: any) {
      onNotify('error', err.message || 'Cover letter generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleRewriteSection = async () => {
    if (!activeDoc) return;
    const excerpt =
      selectedExcerpt.trim() ||
      editorDraft
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter((p) => p.length > 40)[1] ||
      editorDraft.slice(0, 350);

    setRewriting(true);
    try {
      const res = await apiFetch<{
        revisedExcerpt: string;
        updatedMarkdown: string;
        rationale: string;
        qualityCheck: ProseQualityCheck;
      }>(`/api/documents/${activeDoc.id}/rewrite-section`, {
        method: 'POST',
        body: JSON.stringify({
          fullMarkdown: editorDraft,
          selectedText: excerpt,
          actionType: rewriteAction,
          customInstruction: rewriteAction === 'CUSTOM' ? customInstruction : undefined,
        }),
      });
      setDiffProposal({
        original: excerpt,
        revised: res.revisedExcerpt,
        updatedMarkdown: res.updatedMarkdown,
        rationale: res.rationale,
      });
      setQualityCheck(res.qualityCheck);
    } catch (err: any) {
      onNotify('error', err.message || 'Section rewrite failed.');
    } finally {
      setRewriting(false);
    }
  };

  const applyDiffProposal = () => {
    if (!diffProposal) return;
    setUndoStack((prev) => [...prev, editorDraft]);
    setEditorDraft(diffProposal.updatedMarkdown);
    setDiffProposal(null);
    onNotify('success', 'Accepted section edit in editor. Save as New Version when ready.');
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setEditorDraft(prev);
  };

  const handleSaveNewVersion = async (restoreFrom?: DocumentVersion) => {
    const base = restoreFrom || activeDoc;
    if (!base) return;
    setSavingVersion(true);
    try {
      const saved = await apiFetch<DocumentVersion>('/api/documents', {
        method: 'POST',
        body: JSON.stringify({
          applicationId: base.applicationId,
          jobId: base.jobId,
          docType: 'COVER_LETTER',
          templateName: base.templateName || 'Business Letter',
          title: base.title,
          contentMarkdown: restoreFrom ? restoreFrom.contentMarkdown : editorDraft,
          keywordsUsed: base.keywordsUsed || [],
          countryStyle: base.countryStyle || genCountryStyle,
          writingApproach: base.writingApproach || genApproach,
          parentVersionId: base.id,
        }),
      });
      await onRefresh();
      setSelectedDocId(saved.id);
      onNotify('success', `Saved immutable Cover Letter v${saved.versionNumber}.`);
    } catch (err: any) {
      onNotify('error', err.message);
    } finally {
      setSavingVersion(false);
    }
  };

  const handleApproval = async (approvalStatus: 'DRAFT' | 'APPROVED' | 'ARCHIVED') => {
    if (!activeDoc) return;
    try {
      await apiFetch(`/api/documents/${activeDoc.id}/approval`, {
        method: 'PATCH',
        body: JSON.stringify({ approvalStatus }),
      });
      await onRefresh();
      onNotify('success', `Marked cover letter as ${approvalStatus}.`);
    } catch (err: any) {
      onNotify('error', err.message);
    }
  };

  const handleValidateQuality = async () => {
    if (!activeDoc) return;
    try {
      const check = await apiFetch<ProseQualityCheck>(`/api/documents/${activeDoc.id}/validate`, {
        method: 'POST',
        body: JSON.stringify({ contentMarkdown: editorDraft }),
      });
      setQualityCheck(check);
    } catch (err: any) {
      onNotify('error', err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">AI Cover Letter Studio</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Generate natural, employer-specific business cover letters distinct from application emails, edit paragraph by paragraph, and export PDF/DOCX.
          </p>
        </div>
      </div>

      {/* Generator Bar */}
      <form
        onSubmit={handleGenerate}
        className="bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-4"
      >
        <div className="flex items-center gap-2">
          <PenLine className="h-4 w-4 text-[#FF7A45]" />
          <h2 className="text-sm font-semibold text-slate-900">Generate Individual Business Cover Letter</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs items-end">
          <div className="md:col-span-2">
            <label className="block font-medium text-slate-600 mb-1">Target Discovered Job</label>
            <select
              value={genJobId}
              onChange={(e) => {
                const jid = Number(e.target.value);
                setGenJobId(jid || '');
                const found = jobs.find((j) => j.id === jid);
                if (found?.countryCode) setGenCountryStyle(found.countryCode);
              }}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
            >
              <option value="">Select a job opportunity...</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  [{j.countryCode || 'REG'}] {j.title} — {j.company}
                  {j.match ? ` (${j.match.overallScore}%)` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">Country Tone &amp; Style</label>
            <select
              value={genCountryStyle}
              onChange={(e) => setGenCountryStyle(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
            >
              <option value="IN">India (IN) — Direct Professional</option>
              <option value="MY">Malaysia (MY) — Clear &amp; Respectful</option>
              <option value="SG">Singapore (SG) — Concise Achievement</option>
              <option value="AU">Australia (AU) — Practical Australian</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">Writing Approach</label>
            <select
              value={genApproach}
              onChange={(e) => setGenApproach(e.target.value as CoverLetterApproach)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
            >
              {APPROACH_OPTIONS.map((a) => (
                <option key={a.key} value={a.key}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-slate-500">
            Zero AI clichés, zero em/en dashes, strictly grounded in your verified profile. Separate from email cover notes.
          </p>
          <button
            type="submit"
            disabled={generating || !genJobId}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white rounded-xl bg-gradient-to-r from-[#FF8C5A] to-[#FF6A3D] disabled:opacity-50"
          >
            <PenLine className="h-3.5 w-3.5" />
            {generating ? 'Drafting Cover Letter...' : 'Generate Cover Letter Draft'}
          </button>
        </div>
      </form>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
          {(['ALL', 'IN', 'MY', 'SG', 'AU'] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCountryFilter(c)}
              className={`px-2.5 py-1 rounded-lg font-medium ${
                countryFilter === c ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {c === 'ALL' ? `All (${coverLetters.length})` : c}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
          {(['ALL', 'DRAFT', 'APPROVED', 'ARCHIVED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 rounded-lg font-medium ${
                statusFilter === st ? 'bg-[#FFF2EC] text-[#EA580C]' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'ALL' ? 'Any Status' : st}
            </button>
          ))}
        </div>
      </div>

      {/* Main Studio Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left List */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-100 p-4 space-y-2.5 max-h-[720px] overflow-y-auto">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-semibold text-slate-900">Cover Letter Versions ({filteredLetters.length})</h3>
            <History className="h-4 w-4 text-slate-400" />
          </div>
          {filteredLetters.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              No cover letters match the filter yet. Generate one above or run Prepare Docs in Discovery.
            </p>
          ) : (
            filteredLetters.map((doc) => {
              const selected = activeDoc?.id === doc.id;
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setSelectedDocId(doc.id)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors ${
                    selected ? 'border-[#FF7A45] bg-[#FFF8F5]' : 'border-slate-100 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 truncate">{doc.title}</span>
                    <span className="text-[11px] font-mono text-slate-500 shrink-0">v{doc.versionNumber}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      {doc.countryStyle || 'SG'} · {(doc.writingApproach || 'STANDARD').replace(/_/g, ' ')}
                    </span>
                    <span
                      className={`font-semibold ${
                        doc.approvalStatus === 'APPROVED'
                          ? 'text-emerald-700'
                          : doc.approvalStatus === 'ARCHIVED'
                          ? 'text-slate-400'
                          : 'text-amber-700'
                      }`}
                    >
                      {doc.approvalStatus || 'DRAFT'}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right Interactive Editor + AI Section Rewriter */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-100 p-5 space-y-4">
          {!activeDoc ? (
            <div className="py-16 text-center text-xs text-slate-400">
              Select a cover letter on the left or generate a new one above.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">{activeDoc.title}</h2>
                  <p className="text-xs text-slate-500">
                    Version {activeDoc.versionNumber} · {activeDoc.countryStyle || 'SG'} ·{' '}
                    {activeDoc.aiModel ? `AI: ${activeDoc.aiProvider}/${activeDoc.aiModel}` : 'Edited'} ·{' '}
                    Status: <strong>{activeDoc.approvalStatus || 'DRAFT'}</strong>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleApproval(activeDoc.approvalStatus === 'APPROVED' ? 'DRAFT' : 'APPROVED')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg ${
                      activeDoc.approvalStatus === 'APPROVED'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {activeDoc.approvalStatus === 'APPROVED' ? 'Approved' : 'Approve'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void apiDownloadBlob(
                        `/api/documents/${activeDoc.id}/download?format=pdf`,
                        `${activeDoc.title.replace(/[^a-z0-9._-]+/gi, '_')}.pdf`
                      ).catch((err) => onNotify('error', err.message))
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#FF7A45] rounded-lg hover:bg-[#F0652F]"
                  >
                    <Download className="h-3.5 w-3.5" /> Letter PDF
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void apiDownloadBlob(
                        `/api/documents/${activeDoc.id}/download?format=docx`,
                        `${activeDoc.title.replace(/[^a-z0-9._-]+/gi, '_')}.docx`
                      ).catch((err) => onNotify('error', err.message))
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200"
                  >
                    <FileText className="h-3.5 w-3.5" /> DOCX
                  </button>
                  {(driveConnected || googleToken) && onRequestSaveToDrive && (
                    <button
                      type="button"
                      onClick={() => onRequestSaveToDrive(activeDoc, 'pdf')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-sky-700 bg-sky-50 rounded-lg hover:bg-sky-100"
                    >
                      <CloudUpload className="h-3.5 w-3.5" /> Drive
                    </button>
                  )}
                  {(driveConnected || googleToken) && onRequestCreateGoogleDoc && (
                    <button
                      type="button"
                      onClick={() => onRequestCreateGoogleDoc(activeDoc)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-violet-700 bg-violet-50 rounded-lg hover:bg-violet-100"
                    >
                      Google Doc
                    </button>
                  )}
                </div>
              </div>

              {/* Editor Textarea */}
              <div>
                <div className="flex items-center justify-between mb-1.5 text-xs">
                  <span className="font-medium text-slate-600">
                    Direct Editor (select text below or paste excerpt into AI Section Rewriter)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={undoStack.length === 0}
                      onClick={handleUndo}
                      className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 disabled:opacity-40"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Undo ({undoStack.length})
                    </button>
                    <button
                      type="button"
                      onClick={handleValidateQuality}
                      className="inline-flex items-center gap-1 text-[#EA580C] hover:underline font-medium"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" /> Prose Quality Check
                    </button>
                  </div>
                </div>
                <textarea
                  rows={12}
                  value={editorDraft}
                  onMouseUp={(e) => {
                    const ta = e.currentTarget;
                    const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd).trim();
                    if (sel.length > 10) setSelectedExcerpt(sel);
                  }}
                  onChange={(e) => setEditorDraft(e.target.value)}
                  className="w-full px-3.5 py-3 text-xs font-sans leading-relaxed border border-slate-200 rounded-xl bg-slate-50/50 focus:bg-white focus:outline-none focus:border-[#FF7A45]"
                />
              </div>

              {/* Quality Check Feedback */}
              {qualityCheck && (
                <div
                  className={`rounded-xl p-3 text-xs border ${
                    qualityCheck.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  {qualityCheck.ok ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <CheckCircle2 className="h-4 w-4" /> Natural prose check passed: zero AI clichés, zero em/en dashes, verified names intact.
                    </span>
                  ) : (
                    <div className="space-y-1">
                      <div className="font-semibold inline-flex items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4" /> Prose Quality Warnings:
                      </div>
                      {qualityCheck.warnings.map((w, i) => (
                        <p key={i}>• {w}</p>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Interactive Section AI Rewriter */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 text-xs">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <PenLine className="h-4 w-4 text-[#FF7A45]" />
                  Interactive Paragraph / Section AI Editor
                </div>
                <textarea
                  rows={2}
                  value={selectedExcerpt}
                  onChange={(e) => setSelectedExcerpt(e.target.value)}
                  placeholder="Highlight a paragraph above or paste the exact excerpt to rewrite..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={rewriteAction}
                    onChange={(e) => setRewriteAction(e.target.value as RewriteActionType)}
                    className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
                  >
                    {REWRITE_ACTIONS.map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                  {rewriteAction === 'CUSTOM' && (
                    <input
                      type="text"
                      value={customInstruction}
                      onChange={(e) => setCustomInstruction(e.target.value)}
                      placeholder="Custom instruction (e.g. emphasize cloud cost optimization)..."
                      className="flex-1 min-w-[200px] px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
                    />
                  )}
                  <button
                    type="button"
                    disabled={rewriting}
                    onClick={handleRewriteSection}
                    className="px-3.5 py-1.5 font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                  >
                    {rewriting ? 'Rewriting Section...' : 'Rewrite Selected Excerpt'}
                  </button>
                </div>

                {/* Original vs Revised Diff Preview */}
                {diffProposal && (
                  <div className="rounded-xl bg-white border border-[#FFE4D6] p-3.5 space-y-3">
                    <div className="text-[11px] font-semibold text-[#EA580C]">
                      Proposed Section Diff — {diffProposal.rationale}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="p-2.5 rounded-lg bg-rose-50/70 border border-rose-100">
                        <div className="font-semibold text-rose-800 mb-1">Original</div>
                        <p className="text-slate-700 whitespace-pre-wrap">{diffProposal.original}</p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-100">
                        <div className="font-semibold text-emerald-800 mb-1">Revised</div>
                        <p className="text-slate-700 whitespace-pre-wrap">{diffProposal.revised}</p>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setDiffProposal(null)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 font-medium text-slate-600 bg-slate-100 rounded-lg"
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </button>
                      <button
                        type="button"
                        onClick={applyDiffProposal}
                        className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-emerald-600 rounded-lg"
                      >
                        <Check className="h-3.5 w-3.5" /> Accept Edit
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={savingVersion || activeDoc.contentMarkdown === editorDraft}
                  onClick={() => handleSaveNewVersion()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#FF8C5A] to-[#FF6A3D] rounded-xl disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingVersion ? 'Saving...' : `Save as New Version (v${activeDoc.versionNumber + 1})`}
                </button>
                <button
                  type="button"
                  disabled={savingVersion}
                  onClick={() => handleSaveNewVersion(activeDoc)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Restore This Version Cleanly
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
