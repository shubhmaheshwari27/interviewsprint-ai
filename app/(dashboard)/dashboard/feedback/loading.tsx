import { FormSkeleton, ListSkeleton, LoadingAnnouncement, PageHeaderSkeleton } from "@/components/loading/skeletons"

export default function Loading() {
  return (
    <div className="space-y-8">
      <LoadingAnnouncement label="Loading feedback" />
      <PageHeaderSkeleton action={false} />
      <FormSkeleton fields={4} />
      <ListSkeleton rows={4} />
    </div>
  )
}
