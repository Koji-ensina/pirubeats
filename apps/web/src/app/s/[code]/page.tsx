import { GameRoot } from "@/components/GameRoot";

export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <GameRoot code={code} />;
}
