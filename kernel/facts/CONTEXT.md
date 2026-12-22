# Facts

The form in which every engine reports what is true about its part (Fact), and the class that looks (Probe). The Board (care/pulse) collects them.

- Kind: rule · state: built · after: -

## The code

`Fact` and `Probe` lived in care/pulse, so every engine that reports its health waited for the Health engine. They use only
`java.util`, and every engine speaks them, so they are part of the Foundation. The package name stayed
(`meridian.checks.pulse`): the Board fills in a Fact's owner and times through its package-private constructor.
