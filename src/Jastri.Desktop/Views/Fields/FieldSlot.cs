using Avalonia.Controls;

namespace Jastri.Desktop.Views.Fields;

/// <summary>The item root for one field on the form.</summary>
/// <remarks>
/// A drag reads the form as a list of these, so the bounds of every field and group are
/// found by type rather than by walking for a name.
/// </remarks>
public sealed class FieldSlot : Panel
{
}
