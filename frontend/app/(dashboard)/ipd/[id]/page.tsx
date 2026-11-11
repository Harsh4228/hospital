import { AdmissionDetailPage } from '@/features/ipd';

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function Page({ params }: PageProps) {
  const { id } = await params;
  return <AdmissionDetailPage id={id} />;
}
