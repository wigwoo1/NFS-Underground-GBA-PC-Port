/* Included inside native_read_owned after validmem. The caller owns out.
   Restrict to large contiguous reads of ordinary cartridge ROM in bank zero.
   Small, hardware-backed, mirrored and out-of-range reads retain bus semantics. */
if(bytes>=4096 && address>=0x08001000u && address<0x08800000u){
 struct GBA *board=c->board;
 size_t offset=(size_t)(address-0x08000000u);
 if(board && board->memory.rom && offset<board->memory.romSize &&
    bytes<=board->memory.romSize-offset && bytes<=0x08800000u-address){
  const uint8_t *src=(const uint8_t*)board->memory.rom+offset;
#ifdef NF_VERIFY_ROM_COPY
  nf_verify_rom_copy(address,src,bytes);
#endif
  memcpy(out,src,bytes);
  return 1;
 }
}
