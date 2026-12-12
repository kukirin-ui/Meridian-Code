# Media stage

The media engine's page. Parallel opens it the way it opens the Fixer and Lab: one view, this station's page.

It knows five kinds: image, video, audio, graphics, scene3d. For each it writes the code and draws the pixels from the same description. A video is four frames of that drawing. A sound is the oscillator code plus one drawn cycle; Play uses that frequency, it does not read the code back. A graphic's code is the SVG.

Words it knows: red, green, blue, white, copper, circle, square, box, sine, a tone in Hz, low, high. Anything else is not drawn, and the page says so. The same words always give the same picture.

It does not ask Core for a model, because this drawing is not a model's answer. It never names a port, a model file or a setting. It does not run the code it shows.

- Kind: service · state: built · after: -
