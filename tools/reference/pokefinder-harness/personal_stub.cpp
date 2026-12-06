// Test-only stub: loads BDSP personal entries from PokeFinder's personal_bdsp.bin
// using the same byte offsets as PokeFinder's Core/Resources/Embed/embed_personal.py
#include <Core/Parents/PersonalLoader.hpp>
#include <Core/Parents/PersonalInfo.hpp>
#include <fstream>
#include <vector>
#include <map>
static std::vector<unsigned char> data;
static std::map<int, PersonalInfo*> cache;
namespace PersonalLoader {
const PersonalInfo *getPersonal(Game version) { return nullptr; }
const PersonalInfo *getPersonal(Game version, u16 specie, u8 form) {
  if (data.empty()) { std::ifstream f(PERSONAL_BIN, std::ios::binary); data.assign(std::istreambuf_iterator<char>(f), {}); }
  if (cache.count(specie)) return cache[specie];
  size_t i = specie * 0x44; auto rd=[&](size_t o){return (u16)(data[i+o]|(data[i+o+1]<<8));};
  auto *p = new PersonalInfo({data[i],data[i+1],data[i+2],data[i+4],data[i+5],data[i+3]},{data[i+6],data[i+7]},{rd(0xc),rd(0xe),rd(0x10)},data[i+0x12],{rd(0x18),rd(0x1a),rd(0x1c)},data[i+0x20],rd(0x1e),rd(0x3e),(bool)((data[i+0x21]>>6)&1));
  cache[specie]=p; return p;
}
}
