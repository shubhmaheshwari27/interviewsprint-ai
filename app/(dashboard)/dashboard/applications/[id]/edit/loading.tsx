import { FormSkeleton, LoadingAnnouncement, PageHeaderSkeleton } from "@/components/loading/skeletons"

export default function Loading() {
  return (
    <div className="space-y-8">
      <LoadingAnnouncement label="Loading form" />
      <PageHeaderSkeleton action={false} />
      <FormSkeleton fields={8} />
    </div>
  )
}
