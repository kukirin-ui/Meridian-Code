# Score card

After a Meridian Index or a speed test in Model Lab, **Share score card** makes one picture of that run: the score big
("72 of 100", or "18.0 t/s writing"), the model alone and its speed, the phone's chip and the model, and the day. It is
drawn by the media painter (`media/render`, the one painter) in the page's theme colours and goes out through Android's
share sheet (front/shell ShareOut).

Every number comes from the run's own record in Model Lab; a number the run does not have is left out, never filled in.

- Kind: converter · state: built · after: render
- Page: `web/meridian-scorecard.js` (MeridianScoreCard.card / scene / share), loaded in Chat.
