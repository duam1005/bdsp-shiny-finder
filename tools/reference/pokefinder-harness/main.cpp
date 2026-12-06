#include <Core/Gen8/Generators/StaticGenerator8.hpp>
#include <Core/Gen8/StaticTemplate8.hpp>
#include <Core/Gen8/Profile8.hpp>
#include <Core/Parents/Filters/StateFilter.hpp>
#include <Core/Gen8/States/State8.hpp>
#include <Core/Enum/Lead.hpp>
#include <Core/RNG/Xorshift.hpp>
#include <cstdio>
#include <cstdlib>
// usage: harness <s0> <s1> <s2> <s3> <species> <maxAdv> <tid> <sid> [initialAdvances] [offset]
int main(int argc, char **argv) {
  if (argc >= 2 && std::string(argv[1]) == "raw") {
    // raw <seed0 u64> <seed1 u64> <n>: print n raw Xorshift::next() outputs
    u64 a = strtoull(argv[2],0,0), b = strtoull(argv[3],0,0); int n = atoi(argv[4]);
    Xorshift x(a,b); printf("[");
    for (int i=0;i<n;i++) printf("%s%u", i?",":"", x.next());
    printf("]\n");
    // jump check
    if (argc>5){ u32 j=strtoul(argv[5],0,0); Xorshift y(a,b,j); printf("%u\n", y.next()); }
    return 0;
  }
  u32 s[4]; for (int i=0;i<4;i++) s[i]=strtoul(argv[1+i],0,0);
  u16 sp = atoi(argv[5]); u32 maxAdv = atoi(argv[6]); u16 tid=atoi(argv[7]), sid=atoi(argv[8]);
  u32 init = argc>9?atoi(argv[9]):0, off = argc>10?atoi(argv[10]):0;
  StaticTemplate8 tmpl(Game::BDSP, sp, 0, Shiny::Random, 255, 255, 0, 5, false, false);
  Profile8 prof("t", Game::BD, tid, sid, false, false, false);
  std::array<u8,6> mn{0,0,0,0,0,0}, mx{31,31,31,31,31,31}; std::array<bool,25> nat; nat.fill(true); std::array<bool,16> pw; pw.fill(true);
  StateFilter filt(255,255,255,0,255,0,255,0,255,true,mn,mx,nat,pw);
  StaticGenerator8 gen(init, maxAdv, off, Lead::None, tmpl, prof, filt);
  u64 seed0 = ((u64)s[0]<<32)|s[1], seed1=((u64)s[2]<<32)|s[3];
  auto states = gen.generate(seed0, seed1);
  printf("[\n");
  for (size_t i=0;i<states.size();i++){ auto &st=states[i];
    printf("%s{\"advances\":%u,\"ec\":%u,\"pid\":%u,\"ivs\":[%u,%u,%u,%u,%u,%u],\"ability\":%u,\"gender\":%u,\"nature\":%u,\"shiny\":%u,\"height\":%u,\"weight\":%u}\n", i?",":"",
      st.getAdvances(), st.getEC(), st.getPID(), st.getIV(0),st.getIV(1),st.getIV(2),st.getIV(3),st.getIV(4),st.getIV(5), st.getAbility(), st.getGender(), st.getNature(), st.getShiny(), st.getHeight(), st.getWeight()); }
  printf("]\n");
}
