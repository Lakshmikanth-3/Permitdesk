import { PermitForm } from "@/components/permit-form";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PermitForm id={id} />;
}
