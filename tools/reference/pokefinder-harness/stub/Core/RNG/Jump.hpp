// Test-only stub: the harness never jumps >=256 advances, so the GF(2) jump polynomial is not needed.
#ifndef JUMP_HPP
#define JUMP_HPP
#include <Core/Global.hpp>
#include <Core/RNG/SIMD.hpp>
#include <cstdlib>
namespace Jump { template <int period> vuint128 computeJumpPolynomial(const vuint128 &, const vuint128 &, u32) { std::abort(); } }
namespace gf2 { template <class T> struct BitPolynomial {}; }
namespace Jump { inline gf2::BitPolynomial<u64> computeJumpPolynomial(const u8 *, int, u32) { std::abort(); } }
#endif
