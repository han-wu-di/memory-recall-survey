import "./globals.css";
export const viewport = {width:'device-width', initialScale:1, viewportFit:'cover',interactiveWidget:'resizes-content'}
export const metadata = {
  title:"骚年，想挑战人类记忆的极限吗", description:"10 个词，3 道口算。加入我们！入会暗号是……等一下，我刚才还记得的。",
  openGraph:{title:"骚年，想挑战人类记忆的极限吗",description:"10 个词，3 道口算，约 2 分钟。就差你了！",images:["/memory.webp"]},
  robots:{index:false,follow:false}, icons:{icon:"/favicon.svg"}
};
export default function Layout({children}:{children:React.ReactNode}) {
  return <html lang="zh-CN"><body>{children}</body></html>
}