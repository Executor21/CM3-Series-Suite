#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "core.h"
int main(void){
  int W=8,H=6; u16 *s=malloc(W*H*2);
  for(int y=0;y<H;y++)for(int x=0;x<W;x++) s[y*W+x]=(x&1)?0xffff:0x0000; // stripes
  int dw=16,dh=12; u32 *o=malloc(dw*dh*4); int xi[16],xw[16];
  smooth_scale((u8*)s,W*2,16,0x07e0,W,H,0,0,W,H,o,dw,dh,xi,xw);
  for(int x=0;x<dw;x++) printf("%02x ",o[x]&255); printf("\n");
  // same size = identity
  u32 *o2=malloc(W*H*4); int a[8],b[8];
  smooth_scale((u8*)s,W*2,16,0x07e0,W,H,0,0,W,H,o2,W,H,a,b);
  int bad=0; for(int i=0;i<W*H;i++){ u32 v=px_to_rgb((u8*)s+ (i/W)*W*2,i%W,16,0x07e0); if(o2[i]!=v) bad++; }
  printf("identity mismatches: %d\n",bad);
  // flat colour stays flat
  for(int i=0;i<W*H;i++) s[i]=0xf800;
  smooth_scale((u8*)s,W*2,16,0x07e0,W,H,2,1,4,3,o,dw,dh,xi,xw);
  int flat=1; for(int i=0;i<dw*dh;i++) if(o[i]!=0xf80000 && o[i]!=0xff0000) flat=0; printf("flat red stays red: %d (%06x)\n",flat,o[5]);
  return 0; }
