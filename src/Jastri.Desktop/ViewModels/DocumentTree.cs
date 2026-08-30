using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Globalization;
using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels;

/// <summary>
/// The explorer rows for one document, with the open, picked, and error marks they carry.
/// </summary>
internal sealed class DocumentTree
{
    private readonly Document _document;
    private readonly Dictionary<string, TreeNodeViewModel> _nodesByPointer = [];
    private readonly HashSet<string> _openNodes = [];
    private IReadOnlySet<string> _problemPointers = new HashSet<string>(StringComparer.Ordinal);
    private string _selectedPointer = string.Empty;
    private bool _isDesignMode;

    /// <summary>
    /// Binds the tree to one document.
    /// </summary>
    /// <param name="document">The document to show.</param>
    public DocumentTree(Document document)
    {
        _document = document;
    }

    /// <summary>
    /// The rows, in file order, with the children of every open row listed under it.
    /// </summary>
    public ObservableCollection<TreeNodeViewModel> Nodes { get; } = [];

    /// <summary>
    /// The pointers that break a rule. Writing this repaints the error marks.
    /// </summary>
    public IReadOnlySet<string> Problems
    {
        get => _problemPointers;
        set
        {
            _problemPointers = value;
            MarkErrors();
        }
    }

    /// <summary>
    /// True when the eye that hides a field is on show. Writing this repaints the eyes.
    /// </summary>
    public bool IsDesignMode
    {
        get => _isDesignMode;
        set
        {
            _isDesignMode = value;
            MarkEyes();
        }
    }

    /// <summary>
    /// Rebuilds every row from the document.
    /// </summary>
    public void Build()
    {
        Nodes.Clear();
        _nodesByPointer.Clear();
        AddNodes(_document.Root, "", 0);
        MarkErrors();
        MarkEyes();
    }

    /// <summary>
    /// Opens or closes one row.
    /// </summary>
    /// <param name="node">The row to open or close.</param>
    public void Toggle(TreeNodeViewModel node)
    {
        if (!node.HasChildren)
            return;

        if (!_openNodes.Remove(node.Pointer))
            _openNodes.Add(node.Pointer);

        Build();
    }

    /// <summary>
    /// Marks one row and opens it when it has children.
    /// </summary>
    /// <param name="node">The row the user picked.</param>
    /// <remarks>Picking a row never closes it. The caret is the only way to close one.</remarks>
    public void Select(TreeNodeViewModel node)
    {
        _selectedPointer = node.Pointer;

        if (node.HasChildren && _openNodes.Add(node.Pointer))
        {
            Build();   // the rows are rebuilt, so this also marks the new selection
            return;
        }

        foreach (TreeNodeViewModel row in Nodes)
        {
            row.IsSelected = row.Pointer == _selectedPointer;
        }
    }

    /// <summary>
    /// Follows one edit.
    /// </summary>
    /// <param name="change">The edit that landed.</param>
    /// <remarks>
    /// A scalar edit only changes one preview, so the rows stay put and the scroll with them.
    /// Anything else can change the shape of the tree.
    /// </remarks>
    public void Refresh(DocumentChange change)
    {
        if (change.Target == EditTarget.Data
            && _nodesByPointer.TryGetValue(change.Pointer, out TreeNodeViewModel? node))
        {
            bool shapeChanged = node.Refresh();
            if (!shapeChanged && !node.HasChildren)
            {
                MarkErrors();
                return;
            }
        }

        Build();
    }

    private void AddNodes(JsonNode? parent, string pointer, int depth)
    {
        if (parent is JsonObject group)
        {
            foreach (KeyValuePair<string, JsonNode?> pair in group)
            {
                AddNode(pair.Key, JsonPointer.Child(pointer, pair.Key), pair.Value, depth, canHide: true);
            }
            return;
        }

        if (parent is not JsonArray list)
            return;

        for (int index = 0; index < list.Count; index++)
        {
            string key = index.ToString(CultureInfo.InvariantCulture);
            AddNode(key, JsonPointer.Child(pointer, key), list[index], depth, canHide: false);
        }
    }

    private void AddNode(string key, string pointer, JsonNode? value, int depth, bool canHide)
    {
        var node = new TreeNodeViewModel(_document, pointer, key, depth, canHide)
        {
            IsExpanded = _openNodes.Contains(pointer),
            IsSelected = pointer == _selectedPointer,
        };

        Nodes.Add(node);
        _nodesByPointer[pointer] = node;

        if (node.HasChildren && node.IsExpanded)
            AddNodes(value, pointer, depth + 1);
    }

    private void MarkErrors()
    {
        foreach (TreeNodeViewModel node in Nodes)
        {
            node.HasError = _problemPointers.Contains(node.Pointer);
        }
    }

    private void MarkEyes()
    {
        foreach (TreeNodeViewModel node in Nodes)
        {
            node.ShowEye = _isDesignMode && node.CanHide;
        }
    }
}
