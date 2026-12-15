package uk.co.bonappetitcafe.signage;
import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;

public class TransferTest {
    static int request(LocalTransfer t,String code,byte[] payload) throws Exception {
        HttpURLConnection c=(HttpURLConnection)new URL("http://"+t.address+(payload==null?"/":"/send")).openConnection(Proxy.NO_PROXY);
        c.setConnectTimeout(3000);
        c.setReadTimeout(3000);
        if(payload!=null){
            c.setDoOutput(true);
            c.setRequestProperty("Origin","http://"+t.address);
            c.setRequestProperty("X-Display-Code",code);
            try(OutputStream out=c.getOutputStream()){out.write(payload);}
        }
        int status=c.getResponseCode();
        c.disconnect();
        return status;
    }
    public static void main(String[] args) throws Exception {
        System.setProperty("sun.net.http.allowRestrictedHeaders","true");
        File dir=Files.createTempDirectory("signage").toFile();
        byte[] image=Files.readAllBytes(Paths.get("res/drawable/banner.png"));
        ByteArrayOutputStream data=new ByteArrayOutputStream();
        DataOutputStream out=new DataOutputStream(data);
        out.writeByte(2);
        for(int i=0;i<2;i++){out.writeInt(image.length);out.write(image);}
        byte[] payload=data.toByteArray();
        try(LocalTransfer t=new LocalTransfer(InetAddress.getLoopbackAddress(),dir,"test")){
            FutureTask<String> received=new FutureTask<>(t::receive);
            new Thread(received).start();
            assert request(t,"",null)==200;
            assert request(t,"bad",payload)==403;
            assert request(t,t.code,new byte[]{1,127,0,0,0,0})==400;
            assert dir.list().length==0;
            assert request(t,t.code,payload)==200;
            assert received.get(3,TimeUnit.SECONDS)!=null;
            for(String name:new String[]{"00.png","01.png"}){
                File f=new File(dir,name);
                assert Arrays.equals(image,Files.readAllBytes(f.toPath()));
                Files.delete(f.toPath());
            }
        }
        for(byte[] bad:new byte[][]{Arrays.copyOf(payload,payload.length-1),new byte[20],Arrays.copyOf(payload,payload.length+1)}){
            try {
                LocalTransfer.unpack(new DataInputStream(new ByteArrayInputStream(bad)),bad.length,dir);
                throw new AssertionError("Invalid upload accepted");
            }catch(IOException expected){}
            for(File f:dir.listFiles()) Files.delete(f.toPath());
        }
        Files.delete(dir.toPath());
        System.out.println("Passed loopback HTTP, PIN, size, byte identity, truncation and trailing data tests.");
    }
}
