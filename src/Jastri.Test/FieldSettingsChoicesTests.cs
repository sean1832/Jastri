using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class FieldSettingsChoicesTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "title": { "type": "string" },
            "size": { "type": "string", "enum": [ "Small", "Large" ], "default": "Small" },
            "count": { "type": "integer" }
          }
        }
        """;

    private const string DataJson = """
        {
          "title": "Hello",
          "size": "Small",
          "count": 3
        }
        """;

    private static DocumentViewModel Sample(bool designMode, out Document document)
    {
        document = Document.Parse(DataJson, SchemaJson);
        return new DocumentViewModel(document) { IsDesignMode = designMode };
    }

    private static JsonNode? Schema(Document document, string pointer)
    {
        JsonPointer.TryResolve(document.SchemaRoot, pointer, out JsonNode? node);
        return node;
    }

    private static JsonNode? Data(Document document, string pointer)
    {
        JsonPointer.TryResolve(document.Root, pointer, out JsonNode? node);
        return node;
    }

    private static List<string> Values(Document document, string pointer)
    {
        List<string> values = [];
        if (Schema(document, pointer) is not JsonArray list)
            return values;

        foreach (JsonNode? entry in list)
        {
            values.Add(entry!.GetValue<string>());
        }
        return values;
    }

    private static FieldViewModel Field(DocumentViewModel form, string pointer)
    {
        foreach (FieldViewModel field in form.Fields)
        {
            if (field.Pointer == pointer)
                return field;
        }
        throw new InvalidOperationException("No field for " + pointer);
    }

    [Fact]
    public void ShowChoices_OnAString_IsTrue()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/title");

        Assert.True(form.Settings!.ShowChoices);
    }

    [Fact]
    public void ShowChoices_OnANumber_IsFalse()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/count");

        Assert.False(form.Settings!.ShowChoices);
    }

    [Fact]
    public void Choices_OnOpen_ReadTheSchema()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/size");

        Assert.Equal(["Small", "Large"], form.Settings!.Choices.Select(choice => choice.Text));
    }

    [Fact]
    public void AddChoice_OnAPlainField_WritesTheKeyword()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/title");

        form.Settings!.AddChoice();

        Assert.Equal(["Value"], Values(document, "/properties/title/enum"));
    }

    [Fact]
    public void AddChoice_OnAPlainField_MakesADropdown()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/title");

        form.Settings!.AddChoice();

        Assert.IsType<ChoiceFieldViewModel>(Field(form, "/title"));
    }

    [Fact]
    public void AddChoice_Twice_TakesAValueNobodyUses()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/title");

        form.Settings!.AddChoice();
        form.Settings!.AddChoice();

        Assert.Equal(["Value", "Value2"], Values(document, "/properties/title/enum"));
    }

    [Fact]
    public void RemoveChoice_LastValue_DropsTheKeyword()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/size");

        form.Settings!.RemoveChoice(form.Settings.Choices[1]);
        form.Settings!.RemoveChoice(form.Settings.Choices[0]);

        Assert.Null(Schema(document, "/properties/size/enum"));
    }

    [Fact]
    public void RemoveChoice_LastValue_MakesATextField()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/size");

        form.Settings!.RemoveChoice(form.Settings.Choices[1]);
        form.Settings!.RemoveChoice(form.Settings.Choices[0]);

        Assert.IsType<StringFieldViewModel>(Field(form, "/size"));
    }

    [Fact]
    public void MoveChoiceDown_Written_ReordersTheKeyword()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/size");

        form.Settings!.MoveChoiceDown(form.Settings.Choices[0]);

        Assert.Equal(["Large", "Small"], Values(document, "/properties/size/enum"));
    }

    [Fact]
    public void MoveChoiceUp_AtTheTop_ChangesNothing()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/size");

        form.Settings!.MoveChoiceUp(form.Settings.Choices[0]);

        Assert.Equal(["Small", "Large"], Values(document, "/properties/size/enum"));
    }

    [Fact]
    public void Text_Renamed_LandsInTheSchema()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/size");

        form.Settings!.Choices[0].Text = "Tiny";

        Assert.Equal(["Tiny", "Large"], Values(document, "/properties/size/enum"));
    }

    [Fact]
    public void Text_Emptied_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/size");

        form.Settings!.Choices[0].Text = "";

        Assert.Equal(["Small", "Large"], Values(document, "/properties/size/enum"));
        Assert.Equal("A value cannot be empty.", form.Settings!.Refusal);
    }

    [Fact]
    public void Text_ASiblingValue_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/size");

        form.Settings!.Choices[0].Text = "Large";

        Assert.Equal(["Small", "Large"], Values(document, "/properties/size/enum"));
        Assert.Equal("Every value must differ.", form.Settings!.Refusal);
    }

    [Fact]
    public void Text_ASiblingValue_KeepsTheOldText()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/size");

        form.Settings!.Choices[0].Text = "Large";

        Assert.Equal("Small", form.Settings!.Choices[0].Text);
    }

    [Fact]
    public void RemoveChoice_TheChosenDefault_ClearsIt()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/size");

        form.Settings!.RemoveChoice(form.Settings.Choices[0]);

        Assert.Null(Schema(document, "/properties/size/default"));
    }

    [Fact]
    public void RemoveChoice_TheChosenDefault_TakesOneUndo()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/size");
        form.Settings!.RemoveChoice(form.Settings.Choices[0]);

        form.Undo();

        Assert.Equal(["Small", "Large"], Values(document, "/properties/size/enum"));
        Assert.Equal("Small", Schema(document, "/properties/size/default")?.GetValue<string>());
    }

    [Fact]
    public void RemoveChoice_ADefaultStillOffered_KeepsIt()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/size");

        form.Settings!.RemoveChoice(form.Settings.Choices[1]);

        Assert.Equal("Small", Schema(document, "/properties/size/default")?.GetValue<string>());
    }

    [Fact]
    public void ShowWidget_WithValues_IsFalse()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/size");

        Assert.False(form.Settings!.ShowWidget);
    }

    [Fact]
    public void ShowWidget_AfterTheLastValueLeaves_IsTrue()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/size");

        form.Settings!.RemoveChoice(form.Settings.Choices[1]);
        form.Settings!.RemoveChoice(form.Settings.Choices[0]);

        Assert.True(form.Settings!.ShowWidget);
    }

    [Fact]
    public void DefaultChoices_WithValues_LeadWithAnEmptyOne()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/size");

        Assert.Equal(["", "Small", "Large"], form.Settings!.DefaultChoices);
    }

    [Fact]
    public void ShowDefault_WithValues_IsFalse()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/size");

        Assert.False(form.Settings!.ShowDefault);
        Assert.True(form.Settings!.ShowDefaultChoice);
    }

    [Fact]
    public void AddChoice_InEditMode_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: false, out Document document);
        form.SelectField("/title");

        form.Settings!.AddChoice();

        Assert.Null(Schema(document, "/properties/title/enum"));
        Assert.Empty(form.Settings!.Choices);
    }

    [Fact]
    public void Choices_DataAlreadyOutsideTheList_AreLeftAlone()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/size");

        form.Settings!.RemoveChoice(form.Settings.Choices[0]);

        Assert.Equal("Small", Data(document, "/size")?.GetValue<string>());
    }

    [Fact]
    public void ShowChoices_AListWithANonStringEntry_IsFalse()
    {
        const string mixedSchema = """
            {
              "type": "object",
              "properties": {
                "size": { "type": "string", "enum": [ "Small", 2 ] }
              }
            }
            """;
        using DocumentViewModel form = new(Document.Parse("""{ "size": "Small" }""", mixedSchema))
        {
            IsDesignMode = true,
        };
        form.SelectField("/size");

        Assert.False(form.Settings!.ShowChoices);
        Assert.False(form.Settings!.ShowWidget);
    }
}
