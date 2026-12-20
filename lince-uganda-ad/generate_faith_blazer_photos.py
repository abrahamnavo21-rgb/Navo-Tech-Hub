import torch, os
from diffusers import AutoPipelineForText2Image
pipe = AutoPipelineForText2Image.from_pretrained("stabilityai/sdxl-turbo", torch_dtype=torch.bfloat16, variant="fp16")
pipe.set_progress_bar_config(disable=True)
STYLE = ", realistic photo, natural light, sharp focus, 35mm photograph, no text"
FAITH = "a young Ugandan woman wearing a green head wrap and a smart dark green blazer over a white blouse, shop manager"
SHOP = "a bright modern underwear and vest clothing shop in Kampala"
P = {
 "faithB": f"portrait of {FAITH}, smiling at the camera, standing on the shop floor of {SHOP}, shelves of folded underwear packs behind her",
 "faithB_arrive": f"{FAITH} holding a clipboard checking a delivery of cardboard boxes in a stockroom, candid action shot",
 "faithB_count": f"{FAITH} checking stock records on a tablet in a stockroom full of shelves with cardboard boxes, candid action shot",
 "faithB_shelf": f"{FAITH} inspecting neatly folded underwear on the shelves of {SHOP}, candid action shot",
 "faithB_label": f"{FAITH} reading the size labels on cardboard boxes in a stockroom, candid action shot",
 "faithB_story3": f"{FAITH} walking out of a stockroom smiling, holding a new packaged pack of underwear in her hands, candid action shot",
}
for k, pr in P.items():
    for seed in (11, 23):
        f = f"img/{k}_{seed}.png"
        if os.path.exists(f): continue
        pipe(prompt=pr + STYLE, num_inference_steps=2, guidance_scale=0.0, width=576, height=704,
             generator=torch.Generator().manual_seed(seed)).images[0].save(f)
