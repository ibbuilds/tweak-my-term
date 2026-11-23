// ═══════════════════════════════════════════════════════════════════════════
//  ECLIPSE — readability layer for Windows Terminal (AtlasEngine)
//  experimental.pixelShaderPath
//
//  The artwork is NOT drawn here. Windows Terminal paints eclipse-art-vN.png
//  behind each pane (backgroundImage), edge to edge through the padding, over
//  the acrylic glass. This shader only decides how much of it reaches the eye:
//
//    t0 = rendered terminal, premultiplied. Empty background arrives as
//         alpha 0, everything drawn (glyphs, cell colours, cursor, selection)
//         as alpha > 0. The output keeps that contract: alpha 0 lets the
//         backdrop through, alpha 1 hides it.
//
//    halo   a soft shadow cut around every glyph, so text never sits directly
//           on bright grass or the moon (2 rings x 8 taps).
//    shade  lines of dense text get a broader, lighter veil (6 taps), faded
//           out near the grid edge so it never ends in a visible step at the
//           padding (which this shader cannot touch).
//
//    cursor a tight blood-red phosphor bloom around the block cursor, found by
//           its signature colour (scheme cursorColor #F2201C). Unfocused panes
//           use another cursor colour, so only the active cursor glows.
//
//  Drawn pixels are returned untouched: no blur, no tint, no contrast change.
//  `Time` is never read, so WT renders on demand only (no animation loop).
// ═══════════════════════════════════════════════════════════════════════════

Texture2D    shaderTexture : register(t0);
SamplerState samplerState;

cbuffer PixelShaderSettings
{
    float  Time;        // never read: keeps rendering on demand
    float  Scale;       // DPI scale (dpi / 96)
    float2 Resolution;
    float4 Background;
};

static const float HALO  = 0.88;   // max veil right next to a glyph
static const float SHADE = 0.50;   // max veil under dense lines
static const float3 CURSOR = float3(242.0, 32.0, 28.0) / 255.0;   // #F2201C, used by no ANSI colour
static const float3 BLOOD  = float3(0.62, 0.025, 0.03);

float cursorHit(float4 c)
{
    return c.a * saturate(1.0 - length(c.rgb - CURSOR) * 25.0);
}

float ink(float2 uv, float2 lo, float2 hi)
{
    return shaderTexture.SampleLevel(samplerState, clamp(uv, lo, hi), 0).a;
}

float4 main(float4 pos : SV_POSITION, float2 tex : TEXCOORD) : SV_TARGET
{
    const float4 term = shaderTexture.SampleLevel(samplerState, tex, 0);
    if (term.a >= 0.999) return term;                       // drawn pixel: untouched

    float w, h;
    shaderTexture.GetDimensions(w, h);
    const float2 R  = float2(w, h);
    const float2 px = 1.0 / R, lo = 0.5 * px, hi = 1.0 - 0.5 * px;

    // halo: nearest ink within ~1.5 and ~3.5 px (DPI-scaled)
    float halo = 0.0, glow = 0.0;
    {
        const float r1 = 1.5 * Scale, r2 = 3.5 * Scale, r3 = 7.0 * Scale;
        [unroll] for (int i = 0; i < 8; i++)
        {
            const float2 d = float2(cos(i * 0.785398), sin(i * 0.785398)) * px;
            const float4 a = shaderTexture.SampleLevel(samplerState, clamp(tex + d * r1, lo, hi), 0);
            const float4 b = shaderTexture.SampleLevel(samplerState, clamp(tex + d * r2, lo, hi), 0);
            const float4 c = shaderTexture.SampleLevel(samplerState, clamp(tex + d * r3, lo, hi), 0);
            halo = max(halo, max(a.a, 0.65 * b.a));
            glow = max(glow, max(cursorHit(a), max(0.50 * cursorHit(b), 0.18 * cursorHit(c))));
        }
    }

    // shade: how much of this line (and its neighbours) is text
    const float2 cell = float2(8.0, 16.0) * Scale * px;    // ≈ half a cell, one line
    const float dens = ink(tex + float2( 2.0, 0.0) * cell, lo, hi) + ink(tex + float2(-2.0, 0.0) * cell, lo, hi)
                     + ink(tex + float2( 5.0, 0.0) * cell, lo, hi) + ink(tex + float2(-5.0, 0.0) * cell, lo, hi)
                     + ink(tex + float2( 0.0, 1.0) * cell, lo, hi) + ink(tex + float2( 0.0,-1.0) * cell, lo, hi);
    const float2 p = tex * R;
    const float edge = min(min(p.x, R.x - p.x), min(p.y, R.y - p.y));
    const float shade = saturate(dens / 3.0) * SHADE * saturate(edge / (12.0 * Scale));

    const float veil = max(halo * HALO, shade);
    // premultiplied black veil under whatever partial coverage the pixel already has
    // cursor bloom is emitted light: added to colour, not to coverage
    return float4(term.rgb + BLOOD * glow * glow * 0.55, term.a + veil * (1.0 - term.a));
}
