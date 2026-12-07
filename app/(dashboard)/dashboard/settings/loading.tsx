import { CardsSkeleton, LoadingAnnouncement, PageHeaderSkeleton } from "@/components/loading/skeletons"

export default function Loading() {
  return (
    <div className="space-y-8">
      <LoadingAnnouncement label="Loading settings" />
      <PageHeaderSkeleton action={false} />
      <CardsSkeleton count={4} height="h-24" />
    </div>
  )
}
