import { ChartsSkeleton, LoadingAnnouncement, PageHeaderSkeleton, StatTilesSkeleton } from "@/components/loading/skeletons"

export default function Loading() {
  return (
    <div className="space-y-8">
      <LoadingAnnouncement label="Loading analytics" />
      <PageHeaderSkeleton action={false} />
      <StatTilesSkeleton />
      <ChartsSkeleton count={4} />
    </div>
  )
}
