import { CardsSkeleton, LoadingAnnouncement, PageHeaderSkeleton } from "@/components/loading/skeletons"

export default function Loading() {
  return (
    <div className="space-y-8">
      <LoadingAnnouncement label="Loading application" />
      <PageHeaderSkeleton />
      <CardsSkeleton count={3} height="h-32" />
    </div>
  )
}
