import {notFound} from "next/navigation";
import {KrewPreview} from "@/components/krew-preview";
export default function PreviewPage(){
  if(process.env.VERCEL_ENV==="production")notFound();
  return <KrewPreview/>;
}
