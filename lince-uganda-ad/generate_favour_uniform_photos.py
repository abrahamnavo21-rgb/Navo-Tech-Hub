import torch, os
from diffusers import AutoPipelineForText2Image
pipe = AutoPipelineForText2Image.from_pretrained("stabilityai/sdxl-turbo", torch_dtype=torch.bfloat16, variant="fp16")
pipe.set_progress_bar_config(disable=True)
STYLE = ", realistic photo, natural light, sharp focus, 35mm photograph, no text, no logo"
FAV = "a young Ugandan woman with her hair in a neat top bun, wearing a staff uniform: a short-sleeved coral pink polo shirt with a white collar and black trousers"
SHOP = "a bright modern underwear and vest clothing shop in Kampala"
SARAH = "a young Ugandan woman with long braids wearing a teal dress"
P = {
 "favU": f"portrait of {FAV}, smiling at the camera, standing beside a display table of folded underwear in {SHOP}",
 "favU_fold": f"{FAV} folding underwear and arranging it neatly on a display table in {SHOP}, candid action shot",
 "favU_measure": f"{FAV} holding a tape measure and helping a female customer find her size in {SHOP}, candid action shot",
 "favU_tags": f"{FAV} checking price tags on hanging vests on a rail in {SHOP}, candid action shot",
 "favU_show": f"{FAV} smiling and pointing at shelves, showing a customer where to find her size in {SHOP}, candid action shot",
 "favU_story2": f"{FAV} helping {SARAH} choose folded underwear packs at a display table in {SHOP}, candid action shot",
}
for k, pr in P.items():
    for seed in (11, 23, 37):
        f = f"img/{k}_{seed}.png"
        if os.path.exists(f): continue
        pipe(prompt=pr + STYLE, num_inference_steps=2, guidance_scale=0.0, width=576, height=704,
             generator=torch.Generator().manual_seed(seed)).images[0].save(f)
