import { ListSkeleton, LoadingAnnouncement, PageHeaderSkeleton } from "@/components/loading/skeletons"
import { Skeleton } from "@/components/ui/skeleton"

export default function Loading() {
  return (
    <div className="space-y-8">
      <LoadingAnnouncement label="Loading applications" />
      <PageHeaderSkeleton />
      <div className="flex flex-wrap gap-3">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-10 w-40" />
      </div>
      <ListSkeleton rows={8} />
    </div>
  )
}
