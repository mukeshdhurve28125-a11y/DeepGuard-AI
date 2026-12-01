import { useMemo, useState } from 'react';
import {
  Archive,
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Info,
  Lock,
  Search,
  Trash2,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  archiveAnalysisInFirestore,
  deleteAnalysisFromFirestore,
} from '../services/detectionService';
import type { AnalysisResult, MediaType, PageRoute, ToastMessage } from '../types/detection';
import { formatTimestamp } from '../utils/formatters';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface HistoryProps {
  realRecords: AnalysisResult[];
  onSelectResult: (result: AnalysisResult) => void;
  onNavigate: (route: PageRoute) => void;
  onOpenAuthModal: () => void;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

type SortField = 'timestamp' | 'confidence' | 'fileName';
type SortDir = 'asc' | 'desc';

const PAGE_SIZE = 6;

export function History({
  realRecords,
  onSelectResult,
  onNavigate,
  onOpenAuthModal,
  onToast,
}: HistoryProps) {
  const { authUser } = useFirebase();
  const [searchQuery, setSearchQuery] = useState('');
  const [mediaFilter, setMediaFilter] = useState<'all' | MediaType>('all');
  const [verdictFilter, setVerdictFilter] = useState<
    'all' | 'real' | 'fake' | 'unconfigured'
  >('all');
  const [sortField, setSortField] = useState<SortField>('timestamp');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<AnalysisResult | null>(null);

  const baseList = realRecords;

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = baseList.filter((item) => {
      if (mediaFilter !== 'all' && item.mediaType !== mediaFilter) return false;
      if (verdictFilter === 'real' && item.classification !== 'Likely Real') return false;
      if (verdictFilter === 'fake' && item.classification !== 'Potentially Manipulated') return false;
      if (verdictFilter === 'unconfigured' && item.classification !== 'MODEL_NOT_CONFIGURED')
        return false;
      if (q) {
        const hay = `${item.id} ${item.fileName} ${item.classification}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'confidence') {
        cmp = (a.confidence ?? -1) - (b.confidence ?? -1);
      } else if (sortField === 'fileName') {
        cmp = a.fileName.localeCompare(b.fileName);
      } else {
        cmp = new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [baseList, mediaFilter, verdictFilter, searchQuery, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedItems = filteredAndSorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
    setCurrentPage(1);
  };

  const handleArchive = async (item: AnalysisResult) => {
    try {
      await archiveAnalysisInFirestore(item.id);
      onToast({
        type: 'info',
        title: 'Record Archived',
        description: `${item.id} locked as archived in Cloud Firestore.`,
      });
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Archive Failed',
        description: err instanceof Error ? err.message : 'Unable to archive analysis record.',
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteAnalysisFromFirestore(deleteTarget.id);
      onToast({
        type: 'info',
        title: 'Record Deleted',
        description: `${deleteTarget.id} removed from Cloud Firestore.`,
      });
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Delete Failed',
        description: err instanceof Error ? err.message : 'Unable to delete analysis record.',
      });
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Analysis History</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Real-time Cloud Firestore ledger of your media verification runs.
          </p>
        </div>

      </div>

      {!authUser && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#101827] px-4 py-3 text-xs text-[#94A3B8]">
          <span className="flex items-center gap-2">
            <Info className="h-4 w-4 text-[#10B981]" />
            Sign in with Firebase to load and manage your persisted Cloud Firestore history.
          </span>
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="inline-flex items-center gap-1.5 font-semibold text-[#10B981] hover:text-[#34D399]"
          >
            <Lock className="h-3.5 w-3.5" />
            Sign In
          </button>
        </div>
      )}

      {/* Search, Filters & Sort Controls */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 rounded-xl border border-slate-800 bg-[#141F30] p-4">
        <div className="md:col-span-5 relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search by file name, ID, or status..."
            aria-label="Search analysis history"
            className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-[#080D18] pl-9 pr-3 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#10B981] focus:outline-none"
          />
        </div>

        <div className="md:col-span-3">
          <select
            value={mediaFilter}
            onChange={(e) => {
              setMediaFilter(e.target.value as 'all' | MediaType);
              setCurrentPage(1);
            }}
            aria-label="Filter by media type"
            className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-[#080D18] px-3 text-sm text-[#F8FAFC] focus:border-[#10B981] focus:outline-none"
          >
            <option value="all">All Media Types</option>
            <option value="video">Video</option>
            <option value="audio">Audio</option>
            <option value="image">Image</option>
          </select>
        </div>

        <div className="md:col-span-4">
          <select
            value={verdictFilter}
            onChange={(e) => {
              setVerdictFilter(
                e.target.value as 'all' | 'real' | 'fake' | 'unconfigured'
              );
              setCurrentPage(1);
            }}
            aria-label="Filter by detection result"
            className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-[#080D18] px-3 text-sm text-[#F8FAFC] focus:border-[#10B981] focus:outline-none"
          >
            <option value="all">All Classifications</option>
            <option value="unconfigured">MODEL_NOT_CONFIGURED</option>
            <option value="real">Likely Real</option>
            <option value="fake">Potentially Manipulated</option>
          </select>
        </div>
      </div>

      {/* Table or Empty State */}
      {pagedItems.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#141F30] p-10 text-center">
          <h3 className="text-base font-semibold text-[#F8FAFC]">
            {realRecords.length === 0
              ? 'No analysis records found.'
              : 'No Matching Records Found'}
          </h3>
          <p className="mt-1.5 text-sm text-[#94A3B8]">
            {realRecords.length === 0
              ? 'Upload a video or audio file to get started.'
              : 'Adjust your search query or filter selections.'}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('detection')}
              className="min-h-[40px] rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#080D18] hover:bg-[#34D399]"
            >
              Analyze Media
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-800 bg-[#141F30] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 bg-[#101827] text-xs font-medium text-[#94A3B8]">
                <tr>
                  <th className="px-5 py-3.5">Analysis ID</th>
                  <th className="px-5 py-3.5">
                    <button
                      type="button"
                      onClick={() => toggleSort('fileName')}
                      className="inline-flex items-center gap-1 hover:text-[#F8FAFC]"
                    >
                      File Name
                      <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-5 py-3.5">Media Type</th>
                  <th className="px-5 py-3.5">Classification</th>
                  <th className="px-5 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('confidence')}
                      className="inline-flex items-center gap-1 hover:text-[#F8FAFC]"
                    >
                      Confidence
                      <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-5 py-3.5">
                    <button
                      type="button"
                      onClick={() => toggleSort('timestamp')}
                      className="inline-flex items-center gap-1 hover:text-[#F8FAFC]"
                    >
                      Date
                      <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {pagedItems.map((item) => (
                  <tr key={item.id} className="transition-colors hover:bg-[#101827]/60">
                    <td className="px-5 py-3.5 font-mono text-xs text-[#94A3B8]">{item.id}</td>
                    <td className="px-5 py-3.5 font-medium text-[#F8FAFC] max-w-[200px] truncate">
                      {item.fileName}
                    </td>
                    <td className="px-5 py-3.5 capitalize text-xs text-[#94A3B8]">
                      {item.mediaType}
                    </td>
                    <td
                      className={`px-5 py-3.5 text-xs font-medium ${
                        item.classification === 'MODEL_NOT_CONFIGURED'
                          ? 'text-[#F59E0B]'
                          : item.isManipulated
                            ? 'text-[#EF4444]'
                            : 'text-[#10B981]'
                      }`}
                    >
                      {item.classification}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs tabular-nums text-[#F8FAFC]">
                      {item.confidence !== null ? `${item.confidence.toFixed(1)}%` : 'N/A'}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#94A3B8] whitespace-nowrap">
                      {formatTimestamp(item.timestamp)}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectResult(item);
                          onNavigate('results');
                        }}
                        className="text-xs font-medium text-[#10B981] hover:text-[#34D399]"
                      >
                        Inspect
                      </button>
                      {item.status !== 'archived' && (
                        <button
                          type="button"
                          onClick={() => void handleArchive(item)}
                          title="Archive record"
                          className="inline-flex items-center text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {(
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          title="Delete record"
                          className="inline-flex items-center text-xs text-[#94A3B8] hover:text-[#EF4444]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-[#101827] px-5 py-3 text-xs text-[#94A3B8]">
            <span className="tabular-nums">
              Showing {(safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filteredAndSorted.length)} of{' '}
              {filteredAndSorted.length} records
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-slate-700 bg-[#141F30] px-2.5 py-1 text-xs text-[#F8FAFC] disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <span className="font-mono tabular-nums px-2">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next page"
                className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-slate-700 bg-[#141F30] px-2.5 py-1 text-xs text-[#F8FAFC] disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Analysis Record?"
        description={`This will permanently remove analysis "${deleteTarget?.id ?? ''}" (${deleteTarget?.fileName ?? ''}) from Cloud Firestore.`}
        confirmLabel="Delete Record"
        variant="danger"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
