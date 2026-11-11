import { DischargeSummaryPrintPage } from '@/features/ipd';

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function Page({ params }: PageProps) {
  const { id } = await params;
  return <DischargeSummaryPrintPage id={id} />;
}
