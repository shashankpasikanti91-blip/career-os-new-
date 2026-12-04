import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CloudUpload,
  Download,
  FileText,
  PenLine,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiDownloadBlob, apiFetch } from '../lib/workspaceAuth.ts';
import type {
  CareerProfile,
  DocumentVersion,
  ProseQualityCheck,
  UploadedResumeRecord,
  WorkExperienceItem,
} from '../types/career.ts';

interface ProfileDocumentsViewProps {
  profile: CareerProfile;
  documents: DocumentVersion[];
  uploadedResumes: UploadedResumeRecord[];
  uploadProgress: number | null;
  busyAction: string | null;
  googleToken?: string | null;
  driveConnected?: boolean;
  onSaveProfile: (patch: Partial<CareerProfile>) => Promise<void>;
  onImportResume: (file: File | null, rawText: string) => Promise<void>;
  onRenameResume?: (id: number, newName: string) => Promise<void>;
  onSetPrimaryResume?: (id: number) => Promise<void>;
  onDeleteResume?: (rec: UploadedResumeRecord) => void;
  onDeleteDocument?: (doc: DocumentVersion) => void;
  onRefresh?: () => Promise<void>;
  onNotify?: (type: 'success' | 'error', message: string) => void;
  onRequestSaveToDrive?: (doc: DocumentVersion, format: 'pdf' | 'docx') => void;
  onRequestCreateGoogleDoc?: (doc: DocumentVersion) => void;
}

const REWRITE_ACTIONS = [
  { key: 'MORE_NATURAL', label: 'Sound More Natural' },
  { key: 'IMPROVE_GRAMMAR', label: 'Fix Grammar' },
  { key: 'MAKE_CONCISE', label: 'Make Concise' },
  { key: 'TECHNICAL_POLISH', label: 'Technical Polish' },
  { key: 'REMOVE_CLICHES', label: 'Remove Clichés' },
  { key: 'REWRITE_INTRO', label: 'Rewrite Intro' },
  { key: 'CUSTOM', label: 'Custom Instruction' },
] as const;

export const ProfileDocumentsView: React.FC<ProfileDocumentsViewProps> = ({
  profile,
  documents,
  uploadedResumes,
  uploadProgress,
  busyAction,
  googleToken,
  driveConnected = false,
  onSaveProfile,
  onImportResume,
  onRenameResume,
  onSetPrimaryResume,
  onDeleteResume,
  onDeleteDocument,
  onRefresh,
  onNotify,
  onRequestSaveToDrive,
  onRequestCreateGoogleDoc,
}) => {
  const [form, setForm] = useState<CareerProfile>(profile);
  const [rawResumePaste, setRawResumePaste] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [previewDocId, setPreviewDocId] = useState<number | null>(documents[0]?.id ?? null);
  const [renamingResumeId, setRenamingResumeId] = useState<number | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Interactive Document Editor State
  const [editorText, setEditorText] = useState('');
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [selectedExcerpt, setSelectedExcerpt] = useState('');
  const [rewriteAction, setRewriteAction] = useState<string>('MORE_NATURAL');
  const [customInstruction, setCustomInstruction] = useState('');
  const [rewriting, setRewriting] = useState(false);
  const [savingVersion, setSavingVersion] = useState(false);
  const [diffProposal, setDiffProposal] = useState<{
    original: string;
    revised: string;
    updatedMarkdown: string;
    rationale: string;
  } | null>(null);
  const [qualityCheck, setQualityCheck] = useState<ProseQualityCheck | null>(null);

  useEffect(() => {
    setForm(profile);
  }, [profile]);

  const previewDoc = documents.find((d) => d.id === previewDocId) || documents[0] || null;

  useEffect(() => {
    if (previewDoc) {
      setEditorText(previewDoc.contentMarkdown);
      setUndoStack([]);
      setDiffProposal(null);
      setQualityCheck(null);
      setSelectedExcerpt('');
    }
  }, [previewDoc?.id, previewDoc?.versionNumber]);

  const handleArrayChange = (
    field: 'preferredLocations' | 'preferredJobTitles' | 'technicalSkills' | 'professionalSkills' | 'certifications' | 'achievements',
    value: string
  ) => {
    setForm((prev) => ({
      ...prev,
      [field]: value.split(',').map((s) => s.trim()).filter(Boolean),
    }));
  };

  const addExperience = () => {
    const item: WorkExperienceItem = {
      id: `exp-${Date.now()}`,
      company: '',
      title: '',
      location: '',
      startDate: '',
      endDate: '',
      current: false,
      highlights: [],
    };
    setForm((prev) => ({ ...prev, experiences: [...prev.experiences, item] }));
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onImportResume(selectedFile, rawResumePaste);
    setSelectedFile(null);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      setSelectedFile(file);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveProfile(form);
  };

  const handleRewriteSection = async () => {
    if (!previewDoc) return;
    const excerpt =
      selectedExcerpt.trim() ||
      editorText
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter((p) => p.length > 35)[0] ||
      editorText.slice(0, 350);

    setRewriting(true);
    try {
      const res = await apiFetch<{
        revisedExcerpt: string;
        updatedMarkdown: string;
        rationale: string;
        qualityCheck: ProseQualityCheck;
      }>(`/api/documents/${previewDoc.id}/rewrite-section`, {
        method: 'POST',
        body: JSON.stringify({
          fullMarkdown: editorText,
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
      onNotify?.('error', err.message || 'Section rewrite failed.');
    } finally {
      setRewriting(false);
    }
  };

  const handleSaveNewVersion = async (restoreDoc?: DocumentVersion) => {
    const base = restoreDoc || previewDoc;
    if (!base) return;
    setSavingVersion(true);
    try {
      const saved = await apiFetch<DocumentVersion>('/api/documents', {
        method: 'POST',
        body: JSON.stringify({
          applicationId: base.applicationId,
          jobId: base.jobId,
          docType: base.docType,
          templateName: base.templateName,
          title: base.title,
          contentMarkdown: restoreDoc ? restoreDoc.contentMarkdown : editorText,
          keywordsUsed: base.keywordsUsed || [],
          countryStyle: base.countryStyle || 'SG',
          writingApproach: base.writingApproach || 'STANDARD_PROFESSIONAL',
          parentVersionId: base.id,
        }),
      });
      if (onRefresh) await onRefresh();
      setPreviewDocId(saved.id);
      onNotify?.('success', `Saved immutable document v${saved.versionNumber}.`);
    } catch (err: any) {
      onNotify?.('error', err.message);
    } finally {
      setSavingVersion(false);
    }
  };

  const handleValidateProse = async () => {
    if (!previewDoc) return;
    try {
      const res = await apiFetch<ProseQualityCheck>(`/api/documents/${previewDoc.id}/validate`, {
        method: 'POST',
        body: JSON.stringify({ contentMarkdown: editorText }),
      });
      setQualityCheck(res);
    } catch (err: any) {
      onNotify?.('error', err.message);
    }
  };

  const handleToggleApproval = async () => {
    if (!previewDoc) return;
    const next = previewDoc.approvalStatus === 'APPROVED' ? 'DRAFT' : 'APPROVED';
    try {
      await apiFetch(`/api/documents/${previewDoc.id}/approval`, {
        method: 'PATCH',
        body: JSON.stringify({ approvalStatus: next }),
      });
      if (onRefresh) await onRefresh();
      onNotify?.('success', `Document marked ${next}.`);
    } catch (err: any) {
      onNotify?.('error', err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Career Profile &amp; Document Studio</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Verify your factual career profile once. Edit generated resumes section by section, inspect diffs, and export natural-prose PDF/DOCX files.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {profile.verifiedByUser ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 font-semibold">
              <CheckCircle2 className="h-4 w-4" />
              Profile Verified
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 text-amber-800 font-semibold">
              Verification Pending
            </span>
          )}
        </div>
      </div>

      {/* Persistent PDF / DOC / DOCX Import Box with Drag & Drop + Progress */}
      <form
        onSubmit={handleImportSubmit}
        className="bg-white rounded-2xl border border-slate-100 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Import PDF, DOC, or DOCX Resume</h2>
            <p className="text-xs text-slate-500">
              AI extracts only factual entries present in your document and marks them for your explicit review.
            </p>
          </div>
          <Upload className="h-5 w-5 text-[#FF7A45]" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`rounded-xl border-2 border-dashed p-4 transition-colors ${
              dragActive ? 'border-[#FF7A45] bg-[#FFF8F5]' : 'border-slate-200 bg-slate-50/50'
            }`}
          >
            <label className="block text-xs font-medium text-slate-700 mb-2">
              Drag &amp; Drop or Choose Resume File (.pdf, .doc, .docx, .txt)
            </label>
            <input
              type="file"
              accept=".pdf,.doc,.docx,.txt,.md"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-[#FFF2EC] file:text-[#EA580C] hover:file:bg-[#FFE5D6]"
            />
            {selectedFile && (
              <p className="text-xs text-slate-700 mt-2 font-medium tabular-nums">
                Selected: {selectedFile.name} ({Math.max(1, Math.round(selectedFile.size / 1024))} KB)
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Or Paste Resume Text</label>
            <textarea
              rows={4}
              value={rawResumePaste}
              onChange={(e) => setRawResumePaste(e.target.value)}
              placeholder="Paste plain resume text here..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
          </div>
        </div>

        {uploadProgress !== null && (
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-medium text-slate-600 tabular-nums">
              <span>Uploading &amp; Extracting Resume...</span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#FF8C5A] to-[#FF6A3D] transition-all duration-200"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busyAction === 'import-resume' || (!selectedFile && !rawResumePaste.trim())}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 disabled:opacity-50"
          >
            {busyAction === 'import-resume' ? 'Extracting Resume...' : 'Upload, Extract & Save Base File'}
          </button>
        </div>

        {uploadedResumes.length > 0 && (
          <div className="border-t border-slate-100 pt-3">
            <div className="text-xs font-semibold text-slate-800 mb-2">
              Persisted Uploaded Resume Files ({uploadedResumes.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-400 border-b border-slate-100">
                    <th className="py-1.5 pr-3">Filename</th>
                    <th className="py-1.5 px-3 text-right">Size</th>
                    <th className="py-1.5 px-3">Status</th>
                    <th className="py-1.5 px-3 text-right">Uploaded</th>
                    <th className="py-1.5 pl-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {uploadedResumes.map((rec) => (
                    <tr key={rec.id}>
                      <td className="py-2 pr-3 font-medium text-slate-800">
                        {renamingResumeId === rec.id ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              className="px-2 py-1 border border-slate-200 rounded-lg text-xs"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                if (onRenameResume && renameDraft.trim()) {
                                  await onRenameResume(rec.id, renameDraft.trim());
                                }
                                setRenamingResumeId(null);
                              }}
                              className="px-2 py-1 bg-slate-900 text-white rounded text-[11px] font-semibold"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingResumeId(null)}
                              className="px-2 py-1 bg-slate-100 text-slate-600 rounded text-[11px]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            {rec.originalFilename}
                            {rec.isPrimaryBase ? ' (Primary Base)' : ''}
                          </>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-600 tabular-nums">
                        {Math.max(1, Math.round(rec.fileSize / 1024))} KB
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={`font-semibold ${
                            rec.extractionStatus === 'EXTRACTED'
                              ? 'text-emerald-700'
                              : rec.extractionStatus === 'FAILED'
                              ? 'text-rose-600'
                              : 'text-amber-700'
                          }`}
                        >
                          {rec.extractionStatus}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right text-slate-500 tabular-nums">
                        {new Date(rec.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {onRenameResume && renamingResumeId !== rec.id && (
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingResumeId(rec.id);
                                setRenameDraft(rec.originalFilename);
                              }}
                              className="text-slate-600 hover:text-slate-900 font-medium"
                            >
                              Rename
                            </button>
                          )}
                          {onSetPrimaryResume && !rec.isPrimaryBase && (
                            <button
                              type="button"
                              onClick={() => void onSetPrimaryResume(rec.id)}
                              className="text-[#EA580C] hover:underline font-medium"
                            >
                              Set Primary
                            </button>
                          )}
                          {onDeleteResume && (
                            <button
                              type="button"
                              onClick={() => onDeleteResume(rec)}
                              className="text-rose-600 hover:underline font-medium"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </form>

      {/* Main Verified Profile Form */}
      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-slate-100 p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-5"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-base font-semibold text-slate-900">Verified Personal Career Profile</h2>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={form.verifiedByUser}
              onChange={(e) => setForm({ ...form, verifiedByUser: e.target.checked })}
              className="rounded border-slate-300 text-[#FF7A45]"
            />
            I verify all details below are truthful and accurate
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
            <input
              type="text"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Email Address</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Phone Number</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Current Location</label>
            <input
              type="text"
              value={form.currentLocation}
              onChange={(e) => setForm({ ...form, currentLocation: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Preferred Locations</label>
            <input
              type="text"
              value={form.preferredLocations.join(', ')}
              onChange={(e) => handleArrayChange('preferredLocations', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Preferred Job Titles</label>
            <input
              type="text"
              value={form.preferredJobTitles.join(', ')}
              onChange={(e) => handleArrayChange('preferredJobTitles', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Years of Experience</label>
            <input
              type="number"
              step="0.5"
              value={form.yearsExperience}
              onChange={(e) => setForm({ ...form, yearsExperience: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Current / Expected Salary</label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Current"
                value={form.currentSalary}
                onChange={(e) => setForm({ ...form, currentSalary: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
              <input
                type="text"
                placeholder="Expected"
                value={form.expectedSalary}
                onChange={(e) => setForm({ ...form, expectedSalary: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Notice Period &amp; Work Mode</label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="e.g. 2 weeks"
                value={form.noticePeriod}
                onChange={(e) => setForm({ ...form, noticePeriod: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
              <select
                value={form.remotePreference}
                onChange={(e) => setForm({ ...form, remotePreference: e.target.value as CareerProfile['remotePreference'] })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
              >
                <option value="REMOTE">Remote</option>
                <option value="HYBRID">Hybrid</option>
                <option value="ONSITE">Onsite</option>
                <option value="ANY">Any</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">LinkedIn URL</label>
            <input
              type="url"
              value={form.linkedinUrl}
              onChange={(e) => setForm({ ...form, linkedinUrl: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">GitHub URL</label>
            <input
              type="url"
              value={form.githubUrl}
              onChange={(e) => setForm({ ...form, githubUrl: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Portfolio URL &amp; Work Auth</label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="url"
                placeholder="Portfolio"
                value={form.portfolioUrl}
                onChange={(e) => setForm({ ...form, portfolioUrl: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
              <input
                type="text"
                placeholder="Work auth"
                value={form.workAuthorization}
                onChange={(e) => setForm({ ...form, workAuthorization: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Technical Skills (comma-separated)</label>
            <input
              type="text"
              value={form.technicalSkills.join(', ')}
              onChange={(e) => handleArrayChange('technicalSkills', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Professional Skills &amp; Certifications</label>
            <input
              type="text"
              value={form.professionalSkills.join(', ')}
              onChange={(e) => handleArrayChange('professionalSkills', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>
        </div>

        {/* Employment History Builder */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Employment History ({form.experiences.length})</h3>
            <button
              type="button"
              onClick={addExperience}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF7A45]"
            >
              <Plus className="h-3.5 w-3.5" /> Add Role
            </button>
          </div>
          {form.experiences.map((exp, idx) => (
            <div key={exp.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
              <input
                type="text"
                placeholder="Company"
                value={exp.company}
                onChange={(e) => {
                  const next = [...form.experiences];
                  next[idx] = { ...exp, company: e.target.value };
                  setForm({ ...form, experiences: next });
                }}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                placeholder="Job Title"
                value={exp.title}
                onChange={(e) => {
                  const next = [...form.experiences];
                  next[idx] = { ...exp, title: e.target.value };
                  setForm({ ...form, experiences: next });
                }}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                placeholder="Dates (e.g. 2022 - Present)"
                value={`${exp.startDate}${exp.endDate ? ` - ${exp.endDate}` : ''}`}
                onChange={(e) => {
                  const [start, end] = e.target.value.split('-').map((s) => s.trim());
                  const next = [...form.experiences];
                  next[idx] = { ...exp, startDate: start || '', endDate: end || '' };
                  setForm({ ...form, experiences: next });
                }}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              />
              <button
                type="button"
                onClick={() => setForm({ ...form, experiences: form.experiences.filter((_, i) => i !== idx) })}
                className="inline-flex items-center justify-end gap-1 text-xs text-rose-600 hover:underline"
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove
              </button>
            </div>
          ))}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Master Base Resume (Preserved Unchanged During Tailoring)</label>
          <textarea
            rows={5}
            value={form.baseResumeText}
            onChange={(e) => setForm({ ...form, baseResumeText: e.target.value })}
            className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl"
            placeholder="Your immutable base resume text..."
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busyAction === 'save-profile'}
            className="px-5 py-2.5 text-sm font-semibold text-white rounded-xl bg-gradient-to-r from-[#FF8C5A] to-[#FF6A3D] hover:from-[#FF7A45] hover:to-[#F05A2B]"
          >
            {busyAction === 'save-profile' ? 'Saving...' : 'Save Verified Profile'}
          </button>
        </div>
      </form>

      {/* Interactive Document Editor, Version History & PDF/DOCX Export */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-100 p-5 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Document Version History ({documents.length})</h2>
          {documents.length === 0 ? (
            <p className="text-xs text-slate-400 py-6">
              Tailored resumes, cover letters, and base resume snapshots appear here with PDF/DOCX export.
            </p>
          ) : (
            <div className="space-y-2 max-h-[540px] overflow-y-auto">
              {documents.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setPreviewDocId(doc.id)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors ${
                    previewDoc?.id === doc.id ? 'border-[#FF7A45] bg-[#FFF8F5]' : 'border-slate-100 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 truncate">{doc.title}</span>
                    <span className="text-[11px] font-mono text-slate-500">v{doc.versionNumber}</span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      {doc.docType.replace(/_/g, ' ')} · {doc.templateName}
                    </span>
                    <span className="font-semibold">{doc.approvalStatus || 'DRAFT'}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-100 p-5 space-y-4">
          {!previewDoc ? (
            <div className="py-16 text-center text-xs text-slate-400">
              Select a document version to inspect, edit section-by-section, and export as PDF or DOCX.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{previewDoc.title}</h3>
                  <p className="text-xs text-slate-500">
                    {previewDoc.docType.replace(/_/g, ' ')} · v{previewDoc.versionNumber} · {previewDoc.templateName}
                    {previewDoc.aiModel ? ` · ${previewDoc.aiProvider}/${previewDoc.aiModel}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleApproval}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg ${
                      previewDoc.approvalStatus === 'APPROVED'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {previewDoc.approvalStatus === 'APPROVED' ? 'Approved' : 'Approve'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void apiDownloadBlob(
                        `/api/documents/${previewDoc.id}/download?format=pdf`,
                        `${previewDoc.title.replace(/[^a-z0-9._-]+/gi, '_')}.pdf`
                      ).catch((err) => onNotify?.('error', err.message))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#FF7A45] rounded-lg hover:bg-[#F0652F]"
                  >
                    <Download className="h-3.5 w-3.5" /> PDF
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void apiDownloadBlob(
                        `/api/documents/${previewDoc.id}/download?format=docx`,
                        `${previewDoc.title.replace(/[^a-z0-9._-]+/gi, '_')}.docx`
                      ).catch((err) => onNotify?.('error', err.message))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200"
                  >
                    <FileText className="h-3.5 w-3.5" /> DOCX
                  </button>
                  {(driveConnected || googleToken) && onRequestSaveToDrive && (
                    <button
                      type="button"
                      onClick={() => onRequestSaveToDrive(previewDoc, 'pdf')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-sky-700 bg-sky-50 rounded-lg hover:bg-sky-100"
                    >
                      <CloudUpload className="h-3.5 w-3.5" /> Save Drive
                    </button>
                  )}
                  {(driveConnected || googleToken) && onRequestCreateGoogleDoc && (
                    <button
                      type="button"
                      onClick={() => onRequestCreateGoogleDoc(previewDoc)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-violet-700 bg-violet-50 rounded-lg hover:bg-violet-100"
                    >
                      Google Doc
                    </button>
                  )}
                  {onDeleteDocument && (
                    <button
                      type="button"
                      onClick={() => onDeleteDocument(previewDoc)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 rounded-lg hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete Version
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 font-medium">
                  Highlight a section below to edit with AI without regenerating the entire document:
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={undoStack.length === 0}
                    onClick={() => {
                      const prev = undoStack[undoStack.length - 1];
                      setUndoStack((s) => s.slice(0, -1));
                      setEditorText(prev);
                    }}
                    className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 disabled:opacity-40"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Undo ({undoStack.length})
                  </button>
                  <button
                    type="button"
                    onClick={handleValidateProse}
                    className="inline-flex items-center gap-1 text-[#EA580C] hover:underline font-semibold"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" /> Prose Quality Check
                  </button>
                </div>
              </div>

              <textarea
                rows={11}
                value={editorText}
                onMouseUp={(e) => {
                  const sel = e.currentTarget.value
                    .slice(e.currentTarget.selectionStart, e.currentTarget.selectionEnd)
                    .trim();
                  if (sel.length > 10) setSelectedExcerpt(sel);
                }}
                onChange={(e) => setEditorText(e.target.value)}
                className="w-full px-3.5 py-3 text-xs font-sans leading-relaxed bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-[#FF7A45]"
              />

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
                      <CheckCircle2 className="h-4 w-4" /> Natural prose check passed (zero clichés or em/en dashes).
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

              {/* Section AI Editor */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5 text-xs">
                <div className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                  <PenLine className="h-3.5 w-3.5 text-[#FF7A45]" />
                  Interactive Section AI Editor
                </div>
                <textarea
                  rows={2}
                  value={selectedExcerpt}
                  onChange={(e) => setSelectedExcerpt(e.target.value)}
                  placeholder="Select text in the editor above or paste the paragraph/bullet you want to refine..."
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={rewriteAction}
                    onChange={(e) => setRewriteAction(e.target.value)}
                    className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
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
                      placeholder="Custom instruction..."
                      className="flex-1 min-w-[180px] px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                    />
                  )}
                  <button
                    type="button"
                    disabled={rewriting}
                    onClick={handleRewriteSection}
                    className="px-3 py-1.5 font-semibold text-white bg-slate-900 rounded-lg disabled:opacity-50"
                  >
                    {rewriting ? 'Rewriting...' : 'Rewrite Selection'}
                  </button>
                </div>

                {diffProposal && (
                  <div className="rounded-xl bg-white border border-[#FFE4D6] p-3 space-y-2.5">
                    <div className="text-[11px] font-semibold text-[#EA580C]">
                      Proposed Section Diff — {diffProposal.rationale}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      <div className="p-2 rounded-lg bg-rose-50/70 border border-rose-100">
                        <div className="font-semibold text-rose-800 mb-1">Original</div>
                        <p className="text-slate-700 whitespace-pre-wrap">{diffProposal.original}</p>
                      </div>
                      <div className="p-2 rounded-lg bg-emerald-50/70 border border-emerald-100">
                        <div className="font-semibold text-emerald-800 mb-1">Revised</div>
                        <p className="text-slate-700 whitespace-pre-wrap">{diffProposal.revised}</p>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setDiffProposal(null)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-slate-600 bg-slate-100 rounded-lg"
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUndoStack((s) => [...s, editorText]);
                          setEditorText(diffProposal.updatedMarkdown);
                          setDiffProposal(null);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 font-semibold text-white bg-emerald-600 rounded-lg"
                      >
                        <Check className="h-3.5 w-3.5" /> Accept
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={savingVersion || editorText === previewDoc.contentMarkdown}
                  onClick={() => handleSaveNewVersion()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#FF8C5A] to-[#FF6A3D] rounded-xl disabled:opacity-40"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingVersion ? 'Saving...' : `Save as New Version (v${previewDoc.versionNumber + 1})`}
                </button>
                <button
                  type="button"
                  disabled={savingVersion}
                  onClick={() => handleSaveNewVersion(previewDoc)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Restore Selected Version
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

