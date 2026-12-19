// Windows Credential Manager. Only the single credential owned by this sync tool.
using System;
using System.Runtime.InteropServices;
using System.Text;
class SyncCredential {
 const string Target="TCG Explorer - Sites translation sync";
 const uint Generic=1, LocalMachine=2;
 [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
 struct Credential {
  public uint flags,type;
  public string target,comment;
  public System.Runtime.InteropServices.ComTypes.FILETIME written;
  public uint size;
  public IntPtr blob;
  public uint persist,count;
  public IntPtr attributes;
  public string alias,user;
 }
 [DllImport("advapi32.dll",CharSet=CharSet.Unicode)]
 static extern bool CredWriteW(ref Credential c,uint flags);
 [DllImport("advapi32.dll",CharSet=CharSet.Unicode)]
 static extern bool CredReadW(string name,uint type,uint flags,out IntPtr ptr);
 [DllImport("advapi32.dll",CharSet=CharSet.Unicode)]
 static extern bool CredDeleteW(string name,uint type,uint flags);
 [DllImport("advapi32.dll")]
 static extern void CredFree(IntPtr p);
 static int Main(string[] args){
  if(args.Length!=1)return 1;
  if(args[0]=="Remove")return CredDeleteW(Target,Generic,0)?0:2;
  if(args[0]=="Store"&&Console.IsInputRedirected){
   byte[] data=Encoding.UTF8.GetBytes(Console.In.ReadToEnd());
   if(data.Length<10||data.Length>2560)return 3;
   var pin=GCHandle.Alloc(data,GCHandleType.Pinned);
   try{
    var c=new Credential {type=Generic,target=Target,size=(uint)data.Length,blob=pin.AddrOfPinnedObject(),persist=LocalMachine,user="TCG Explorer MCP"};
    return CredWriteW(ref c,0)?0:4;
   }finally{Array.Clear(data,0,data.Length);pin.Free();}
  }
  if(args[0]=="Fetch"&&Console.IsOutputRedirected){
   IntPtr p;
   if(!CredReadW(Target,Generic,0,out p))return 5;
   try{
    var c=(Credential)Marshal.PtrToStructure(p,typeof(Credential));
    var data=new byte[c.size];
    Marshal.Copy(c.blob,data,0,data.Length);
    Console.OpenStandardOutput().Write(data,0,data.Length);
    Array.Clear(data,0,data.Length);
    return 0;
   }finally{CredFree(p);}
  }
  return 6;
 }
}
