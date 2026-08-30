namespace Jastri.Desktop.ViewModels;

/// <summary>Where a dragged field lands beside the field under the pointer.</summary>
public enum DropEdge
{
    /// <summary>No drop is over this field.</summary>
    None,
    /// <summary>The field lands in the slot above.</summary>
    Above,
    /// <summary>The field lands in the slot below.</summary>
    Below,
    /// <summary>The field lands inside this group, last.</summary>
    Into,
}
