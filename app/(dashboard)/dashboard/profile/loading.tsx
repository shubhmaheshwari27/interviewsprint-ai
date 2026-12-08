import { CardsSkeleton, LoadingAnnouncement, PageHeaderSkeleton } from "@/components/loading/skeletons"

export default function Loading() {
  return (
    <div className="space-y-8">
      <LoadingAnnouncement label="Loading profile" />
      <PageHeaderSkeleton action={false} />
      <CardsSkeleton count={2} height="h-32" />
    </div>
  )
}
