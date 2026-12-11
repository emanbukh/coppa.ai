import { ActionForm } from "@/components/app/action-form";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { addReviewComment, approveDocument, requestChanges, submitForReview, withdrawFromReview } from "@/lib/actions/reviews";

export interface ReviewEntry {
  id: string;
  decision: string;
  comment: string | null;
  version: number;
  actor: string;
  createdAt: string;
}

const LABEL: Record<string, string> = {
  submitted: "submitted for review",
  withdrawn: "withdrew from review",
  approved: "approved",
  changes_requested: "requested changes",
  comment: "commented",
};
const dateFmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

export function ReviewPanel({
  documentId,
  currentVersion,
  status,
  approvedVersion,
  canEdit,
  canReview,
  isAuthorOrSubmitter,
  history,
}: {
  documentId: string;
  currentVersion: number;
  status: string;
  approvedVersion: number | null;
  canEdit: boolean;
  canReview: boolean;
  isAuthorOrSubmitter: boolean;
  history: ReviewEntry[];
}) {
  const hidden = <input type="hidden" name="documentId" value={documentId} />;
  return (
    <section aria-labelledby="review-heading" className="grid gap-3 rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 id="review-heading" className="font-medium">Review</h2>
        <Badge variant={status === "approved" ? "default" : status === "in_review" ? "secondary" : "outline"}>{status.replace("_", " ")}</Badge>
      </div>
      {approvedVersion && <p className="text-xs text-muted-foreground">Last approved version: v{approvedVersion}</p>}

      {status === "draft" && canEdit && (
        <ActionForm action={submitForReview} submitLabel="Submit for review" ariaLabel="Submit for review">
          {hidden}
          <Label htmlFor="submit-note">Note to reviewers (optional)</Label>
          <Textarea id="submit-note" name="comment" maxLength={4000} className="min-h-14" />
        </ActionForm>
      )}
      {status === "approved" && canEdit && (
        <p className="text-xs text-muted-foreground">Saving a new version returns this document to draft; the approval stays in the history.</p>
      )}

      {status === "in_review" && (
        <>
          <p className="text-xs text-muted-foreground">Editing is locked while the document is under review.</p>
          {canReview && !isAuthorOrSubmitter && (
            <div className="grid gap-2" aria-label="Reviewer decision">
              <p className="text-xs text-muted-foreground">You are reviewing v{currentVersion}.</p>
              <ActionForm action={approveDocument} submitLabel={`Approve v${currentVersion}`} ariaLabel="Approve document">
                {hidden}
                <input type="hidden" name="version" value={currentVersion} />
                <Label htmlFor="approve-note">Comment (optional)</Label>
                <Textarea id="approve-note" name="comment" maxLength={4000} className="min-h-14" />
              </ActionForm>
              <ActionForm action={requestChanges} submitLabel="Request changes" variant="outline" ariaLabel="Request changes">
                {hidden}
                <input type="hidden" name="version" value={currentVersion} />
                <Label htmlFor="changes-note">What needs to change?</Label>
                <Textarea id="changes-note" name="comment" required maxLength={4000} className="min-h-14" />
              </ActionForm>
            </div>
          )}
          {canReview && isAuthorOrSubmitter && (
            <p className="text-xs text-muted-foreground">You wrote, edited or submitted this document, so another reviewer must decide.</p>
          )}
          {(canEdit || isAuthorOrSubmitter) && (
            <ActionForm action={withdrawFromReview} submitLabel="Withdraw" variant="ghost" size="sm" ariaLabel="Withdraw from review">
              {hidden}
            </ActionForm>
          )}
        </>
      )}

      <ActionForm action={addReviewComment} submitLabel="Add comment" variant="secondary" size="sm" ariaLabel="Add comment">
        {hidden}
        <Label htmlFor="review-comment" className="sr-only">Comment</Label>
        <Textarea id="review-comment" name="comment" required maxLength={4000} placeholder="Comment for the team…" className="min-h-14" />
      </ActionForm>

      {history.length > 0 && (
        <ol className="grid gap-2 border-t pt-3 text-sm">
          {history.map((h) => (
            <li key={h.id}>
              <p>
                <span className="font-medium">{h.actor}</span> {LABEL[h.decision] ?? h.decision} <span className="text-muted-foreground">(v{h.version})</span>
              </p>
              {h.comment && <p className="whitespace-pre-wrap text-muted-foreground">“{h.comment}”</p>}
              <p className="text-xs text-muted-foreground">{dateFmt.format(new Date(h.createdAt))}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
